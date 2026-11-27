// Plain Node.js server (http module only, no npm packages).
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const store = require("./store");

const PORT = process.env.PORT || 3000;

// Set JWT_SECRET so logins survive restarts (important with node --watch).
const SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString("hex");
if (!process.env.JWT_SECRET) {
    console.warn("JWT_SECRET is not set. Using a temporary secret; users will be logged out on restart.");
}

const TOKEN_LIFETIME_SECONDS = 8 * 60 * 60;
const MAX_BODY_BYTES = 100 * 1024;

const FAULT_TYPES = ["Network Outage", "Slow Connection", "Router / CPE Issue", "Signal Degradation", "Configuration Request", "Customer Support", "Other"];
const SEVERITIES = ["Critical", "High", "Medium", "Low"];
const STATUSES = ["Open", "In Progress", "Resolved"];

// Only these files are ever served to the browser. server.js, store.js and
// the data folder can never be downloaded.
const STATIC_FILES = {
    "/": { file: "index.html", type: "text/html; charset=utf-8" },
    "/index.html": { file: "index.html", type: "text/html; charset=utf-8" },
    "/style.css": { file: "style.css", type: "text/css; charset=utf-8" },
    "/index.js": { file: "index.js", type: "text/javascript; charset=utf-8" }
};


/* =========================
   RESPONSE HELPERS
========================= */
class HttpError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

function sendJSON(res, status, data, extraHeaders = {}) {
    const body = JSON.stringify(data);

    res.writeHead(status, {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Length": Buffer.byteLength(body),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
        ...extraHeaders
    });
    res.end(body);
}

function readJSONBody(req) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        let size = 0;

        req.on("data", (chunk) => {
            size += chunk.length;

            if (size > MAX_BODY_BYTES) {
                reject(new HttpError(413, "Request is too large."));
                req.destroy();
                return;
            }

            chunks.push(chunk);
        });

        req.on("end", () => {
            if (chunks.length === 0) return resolve({});

            try {
                const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));

                if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
                    return reject(new HttpError(400, "Request body must be a JSON object."));
                }

                resolve(parsed);
            } catch (error) {
                reject(new HttpError(400, "Request body is not valid JSON."));
            }
        });

        req.on("error", () => reject(new HttpError(400, "Could not read the request.")));
    });
}


/* =========================
   AUTHENTICATION (signed tokens)
========================= */
function sign(data) {
    return crypto.createHmac("sha256", SECRET).update(data).digest("base64url");
}

function createToken(user) {
    const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
    const payload = Buffer.from(JSON.stringify({
        id: user.id,
        username: user.username,
        exp: Math.floor(Date.now() / 1000) + TOKEN_LIFETIME_SECONDS
    })).toString("base64url");

    return `${header}.${payload}.${sign(header + "." + payload)}`;
}

function verifyToken(token) {
    const parts = String(token || "").split(".");
    if (parts.length !== 3) return null;

    const expected = Buffer.from(sign(parts[0] + "." + parts[1]));
    const actual = Buffer.from(parts[2]);

    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
        return null;
    }

    try {
        const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
        return payload.exp > Math.floor(Date.now() / 1000) ? payload : null;
    } catch (error) {
        return null;
    }
}

function requireAuth(req) {
    const header = req.headers.authorization || "";
    const user = header.startsWith("Bearer ") ? verifyToken(header.slice(7)) : null;

    if (!user) throw new HttpError(401, "Please log in again.");

    return user;
}

// Login attempts: 20 per 15 minutes per IP address.
const loginAttempts = new Map();

function isRateLimited(ip) {
    const now = Date.now();
    const entry = loginAttempts.get(ip);

    if (!entry || entry.resetAt < now) {
        loginAttempts.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
        return false;
    }

    entry.count += 1;
    return entry.count > 20;
}

setInterval(() => {
    const now = Date.now();
    for (const [ip, entry] of loginAttempts) {
        if (entry.resetAt < now) loginAttempts.delete(ip);
    }
}, 10 * 60 * 1000).unref();


/* =========================
   VALIDATION
========================= */
const FIELD_RULES = {
    customer: (value) => {
        if (typeof value !== "string" || !value.trim()) return "Customer / site name is required.";
        if (value.trim().length > 150) return "Customer / site name must be 150 characters or fewer.";
    },
    faultType: (value) => {
        if (!FAULT_TYPES.includes(value)) return "Fault type is not valid.";
    },
    severity: (value) => {
        if (!SEVERITIES.includes(value)) return "Severity is not valid.";
    },
    status: (value) => {
        if (!STATUSES.includes(value)) return "Status is not valid.";
    },
    description: (value) => {
        if (typeof value !== "string" || !value.trim()) return "Description is required.";
        if (value.trim().length > 5000) return "Description must be 5000 characters or fewer.";
    }
};

const FIELD_LABELS = {
    customer: "Customer / site name",
    faultType: "Fault type",
    severity: "Severity",
    status: "Status",
    description: "Description"
};

// create: every field except status is required.
// update (PATCH): any subset of fields, but at least one.
function validateTicketFields(body, mode) {
    const fields = {};

    for (const [name, rule] of Object.entries(FIELD_RULES)) {
        const value = body[name];

        if (value === undefined) {
            if (mode === "create" && name !== "status") {
                throw new HttpError(400, `${FIELD_LABELS[name]} is required.`);
            }
            continue;
        }

        const problem = rule(value);
        if (problem) throw new HttpError(400, problem);

        fields[name] = typeof value === "string" ? value.trim() : value;
    }

    if (mode === "create" && !fields.status) {
        fields.status = "Open";
    }

    if (mode === "update" && Object.keys(fields).length === 0) {
        throw new HttpError(400, "Send at least one field to update.");
    }

    return fields;
}


/* =========================
   API ROUTES
========================= */
async function handleAPI(req, res, pathname) {
    const method = req.method;

    // ----- POST /api/login (public) -----
    if (pathname === "/api/login") {
        if (method !== "POST") throw new HttpError(405, "Use POST.");

        if (isRateLimited(req.socket.remoteAddress)) {
            throw new HttpError(429, "Too many login attempts. Try again later.");
        }

        const body = await readJSONBody(req);
        const username = String(body.username || "").trim();
        const password = String(body.password || "");

        const user = store.findUser(username);

        if (!user || !store.verifyPassword(password, user.passwordHash)) {
            throw new HttpError(401, "Incorrect username or password.");
        }

        return sendJSON(res, 200, { token: createToken(user), username: user.username });
    }

    // ----- Everything below needs a valid token -----
    requireAuth(req);

    // ----- /api/tickets -----
    if (pathname === "/api/tickets") {
        if (method === "GET") {
            return sendJSON(res, 200, store.listTickets());
        }

        if (method === "POST") {
            const fields = validateTicketFields(await readJSONBody(req), "create");
            return sendJSON(res, 201, store.createTicket(fields));
        }

        throw new HttpError(405, "Use GET or POST.");
    }

    // ----- /api/tickets/:id -----
    const match = pathname.match(/^\/api\/tickets\/(\d+)$/);

    if (match) {
        const id = Number(match[1]);

        if (method === "GET") {
            const ticket = store.getTicket(id);
            if (!ticket) throw new HttpError(404, "Ticket not found.");
            return sendJSON(res, 200, ticket);
        }

        if (method === "PATCH") {
            const changes = validateTicketFields(await readJSONBody(req), "update");
            const ticket = store.updateTicket(id, changes);
            if (!ticket) throw new HttpError(404, "Ticket not found.");
            return sendJSON(res, 200, ticket);
        }

        if (method === "DELETE") {
            if (!store.deleteTicket(id)) throw new HttpError(404, "Ticket not found.");
            return sendJSON(res, 200, { ok: true });
        }

        throw new HttpError(405, "Use GET, PATCH or DELETE.");
    }

    throw new HttpError(404, "Not found.");
}


/* =========================
   STATIC FILES
========================= */
function serveStatic(req, res, pathname) {
    const entry = STATIC_FILES[pathname];

    if (!entry) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        return res.end("Not found");
    }

    if (req.method !== "GET" && req.method !== "HEAD") {
        res.writeHead(405, { Allow: "GET, HEAD" });
        return res.end();
    }

    fs.readFile(path.join(__dirname, entry.file), (error, content) => {
        if (error) {
            res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
            return res.end(`${entry.file} was not found next to server.js.`);
        }

        res.writeHead(200, {
            "Content-Type": entry.type,
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "no-cache"
        });
        res.end(req.method === "HEAD" ? undefined : content);
    });
}


/* =========================
   SERVER
========================= */
const server = http.createServer(async (req, res) => {
    const { pathname } = new URL(req.url, "http://localhost");

    try {
        if (pathname.startsWith("/api/")) {
            await handleAPI(req, res, pathname);
        } else {
            serveStatic(req, res, pathname);
        }
    } catch (error) {
        if (error instanceof HttpError) {
            const headers = error.status === 405 ? { Allow: "GET, POST, PATCH, DELETE" } : {};
            return sendJSON(res, error.status, { error: error.message }, headers);
        }

        console.error(error);
        sendJSON(res, 500, { error: "Server error. Please try again." });
    }
});

server.listen(PORT, () => {
    console.log(`BSS NOC Tracker running at http://localhost:${PORT}`);
});
