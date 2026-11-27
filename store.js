// JSON file storage. Everything that touches the data files lives here,
// so it can be swapped for a real database later without touching server.js.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const DATA_DIR = path.join(__dirname, "data");
const TICKETS_FILE = path.join(DATA_DIR, "tickets.json");
const USERS_FILE = path.join(DATA_DIR, "users.json");

fs.mkdirSync(DATA_DIR, { recursive: true });


/* ---------- File helpers ---------- */
function readJSON(file, fallback) {
    if (!fs.existsSync(file)) return fallback;

    try {
        return JSON.parse(fs.readFileSync(file, "utf8"));
    } catch (error) {
        throw new Error(`Could not read ${path.basename(file)}. Fix or delete the file and restart. (${error.message})`);
    }
}

// Write to a temporary file, then rename, so a crash never leaves a half-written file.
function writeJSON(file, data) {
    const temp = file + ".tmp";
    fs.writeFileSync(temp, JSON.stringify(data, null, 2));
    fs.renameSync(temp, file);
}


/* ---------- Passwords (scrypt) ---------- */
function hashPassword(password) {
    const salt = crypto.randomBytes(16);
    return salt.toString("hex") + ":" + crypto.scryptSync(password, salt, 64).toString("hex");
}

function verifyPassword(password, stored) {
    const [saltHex, hashHex] = String(stored).split(":");
    if (!saltHex || !hashHex) return false;

    const expected = Buffer.from(hashHex, "hex");
    const actual = crypto.scryptSync(password, Buffer.from(saltHex, "hex"), expected.length);

    return crypto.timingSafeEqual(actual, expected);
}


/* ---------- Users ---------- */
let users = readJSON(USERS_FILE, null);

if (!users || users.length === 0) {
    users = [{
        id: 1,
        username: "admin",
        passwordHash: hashPassword(process.env.ADMIN_PASSWORD || "admin123")
    }];
    writeJSON(USERS_FILE, users);
    console.log("Created default user: admin");
}

function findUser(username) {
    return users.find((user) => user.username === username) || null;
}


/* ---------- Tickets ---------- */
const ticketData = readJSON(TICKETS_FILE, { nextId: 1, tickets: [] });

if (!Array.isArray(ticketData.tickets) || typeof ticketData.nextId !== "number") {
    throw new Error("tickets.json has an unexpected format. Fix or delete the file and restart.");
}

function save() {
    writeJSON(TICKETS_FILE, ticketData);
}

function withTicketNo(ticket) {
    return { ...ticket, ticketNo: "NOC-" + String(ticket.id).padStart(4, "0") };
}

function listTickets() {
    // Newest first
    return [...ticketData.tickets].reverse().map(withTicketNo);
}

function getTicket(id) {
    const ticket = ticketData.tickets.find((item) => item.id === id);
    return ticket ? withTicketNo(ticket) : null;
}

function createTicket(fields) {
    const now = new Date().toISOString();

    const ticket = {
        id: ticketData.nextId,
        ...fields,
        dateCreated: now,
        dateUpdated: now
    };

    ticketData.nextId += 1;
    ticketData.tickets.push(ticket);
    save();

    return withTicketNo(ticket);
}

function updateTicket(id, changes) {
    const ticket = ticketData.tickets.find((item) => item.id === id);
    if (!ticket) return null;

    Object.assign(ticket, changes, { dateUpdated: new Date().toISOString() });
    save();

    return withTicketNo(ticket);
}

function deleteTicket(id) {
    const index = ticketData.tickets.findIndex((item) => item.id === id);
    if (index === -1) return false;

    ticketData.tickets.splice(index, 1);
    save();

    return true;
}

module.exports = {
    verifyPassword,
    findUser,
    listTickets,
    getTicket,
    createTicket,
    updateTicket,
    deleteTicket
};
