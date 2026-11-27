// ===================================
// BSS NOC TICKET TRACKER (frontend)
// All ticket data comes from the Node.js API in server.js
// ===================================

const TOKEN_KEY = "bssNocToken";

const $ = (id) => document.getElementById(id);

let tickets = [];
let toastTimer;


// ===================================
// API HELPER (fetch)
// ===================================

function getToken() {
    return sessionStorage.getItem(TOKEN_KEY);
}

async function api(path, { method = "GET", body } = {}) {
    const headers = { "Content-Type": "application/json" };
    const token = getToken();

    if (token) {
        headers.Authorization = "Bearer " + token;
    }

    let response;

    try {
        response = await fetch("/api" + path, {
            method,
            headers,
            body: body ? JSON.stringify(body) : undefined
        });
    } catch (error) {
        throw new Error("Cannot reach the server. Is it running?");
    }

    const data = await response.json().catch(() => ({}));

    // An expired or invalid session sends the user back to the login screen.
    if (response.status === 401 && path !== "/login") {
        logout("Session expired. Please log in again.");
        throw new Error(data.error || "Session expired.");
    }

    if (!response.ok) {
        throw new Error(data.error || "Request failed.");
    }

    return data;
}


// ===================================
// HELPER FUNCTIONS
// ===================================

function escapeHTML(value = "") {
    const characters = {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    };

    return String(value).replace(/[&<>"']/g, (character) => characters[character]);
}

function formatDate(dateString) {
    const date = new Date(dateString);

    if (Number.isNaN(date.getTime())) {
        return "—";
    }

    return date.toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric"
    });
}

function showToast(message) {
    const toast = $("toast");

    toast.textContent = message;
    toast.classList.add("show");

    clearTimeout(toastTimer);

    toastTimer = setTimeout(() => toast.classList.remove("show"), 2800);
}


// ===================================
// LOGIN AND LOGOUT
// ===================================

async function showDashboard() {
    $("loginPage").classList.add("hidden");
    $("dashboardPage").classList.remove("hidden");

    try {
        tickets = await api("/tickets");
    } catch (error) {
        tickets = [];
        showToast(error.message);
    }

    renderTickets();
}

function showLogin() {
    $("dashboardPage").classList.add("hidden");
    $("loginPage").classList.remove("hidden");
}

function logout(message) {
    sessionStorage.removeItem(TOKEN_KEY);
    tickets = [];

    resetTicketForm();
    showLogin();
    $("loginForm").reset();

    if (message) {
        showToast(message);
    }
}

$("loginForm").addEventListener("submit", async function (event) {
    event.preventDefault();

    const submitButton = this.querySelector("button[type='submit']");
    submitButton.disabled = true;

    try {
        const data = await api("/login", {
            method: "POST",
            body: {
                username: $("username").value.trim(),
                password: $("password").value
            }
        });

        sessionStorage.setItem(TOKEN_KEY, data.token);
        $("loginError").textContent = "";

        await showDashboard();

    } catch (error) {
        $("loginError").textContent = error.message;

    } finally {
        submitButton.disabled = false;
    }
});

$("logoutButton").addEventListener("click", () => logout("You have logged out."));


// ===================================
// NAVIGATION
// ===================================

document.querySelectorAll(".nav-link").forEach((link) => {
    link.addEventListener("click", function () {
        document.querySelectorAll(".nav-link").forEach((item) => item.classList.remove("active"));
        this.classList.add("active");
    });
});

$("newTicketButton").addEventListener("click", function () {
    resetTicketForm();
    $("ticketFormSection").scrollIntoView({ behavior: "smooth" });
    $("customer").focus({ preventScroll: true });
});


// ===================================
// CREATE (POST) AND UPDATE (PATCH) TICKETS
// ===================================

$("ticketForm").addEventListener("submit", async function (event) {
    event.preventDefault();

    const ticketId = $("ticketId").value;

    const body = {
        customer: $("customer").value.trim(),
        faultType: $("faultType").value,
        severity: $("severity").value,
        status: $("status").value,
        description: $("description").value.trim()
    };

    if (!body.customer || !body.faultType || !body.severity || !body.description) {
        showToast("Please complete all required fields.");
        return;
    }

    $("saveButton").disabled = true;

    try {
        if (ticketId) {
            const updated = await api("/tickets/" + ticketId, { method: "PATCH", body });
            tickets = tickets.map((item) => (String(item.id) === ticketId ? updated : item));
            showToast("Ticket updated successfully.");
        } else {
            const created = await api("/tickets", { method: "POST", body });
            tickets.unshift(created);
            showToast("Ticket logged successfully.");
        }

        resetTicketForm();
        renderTickets();

    } catch (error) {
        showToast(error.message);

    } finally {
        $("saveButton").disabled = false;
    }
});


// ===================================
// RESET FORM
// ===================================

function resetTicketForm() {
    $("ticketForm").reset();
    $("ticketId").value = "";
    $("formTitle").textContent = "Log a New Ticket";
    $("saveButton").textContent = "Save Ticket →";
    $("cancelEditButton").classList.add("hidden");
    $("status").value = "Open";
}

// Wait for the browser to finish its native form reset first.
$("clearFormButton").addEventListener("click", () => setTimeout(resetTicketForm, 0));

$("cancelEditButton").addEventListener("click", resetTicketForm);


// ===================================
// DISPLAY AND FILTER TICKETS
// ===================================

function renderTickets() {
    const searchTerm = $("searchInput").value.trim().toLowerCase();
    const selectedStatus = $("statusFilter").value;
    const selectedSeverity = $("severityFilter").value;

    const filteredTickets = tickets.filter((ticket) => {
        const searchableText = [
            ticket.ticketNo,
            ticket.customer,
            ticket.faultType,
            ticket.severity,
            ticket.status,
            ticket.description
        ].join(" ").toLowerCase();

        return (
            searchableText.includes(searchTerm) &&
            (!selectedStatus || ticket.status === selectedStatus) &&
            (!selectedSeverity || ticket.severity === selectedSeverity)
        );
    });

    updateStatistics();
    updateTicketTable(filteredTickets);
}

function updateStatistics() {
    const countByStatus = (status) => tickets.filter((ticket) => ticket.status === status).length;

    $("totalTickets").textContent = tickets.length;
    $("openTickets").textContent = countByStatus("Open");
    $("progressTickets").textContent = countByStatus("In Progress");
    $("resolvedTickets").textContent = countByStatus("Resolved");

    $("ticketCount").textContent =
        `${tickets.length} ${tickets.length === 1 ? "ticket" : "tickets"}`;
}

function updateTicketTable(filteredTickets) {
    const tableBody = $("ticketTableBody");

    $("tableSummary").textContent =
        `Showing ${filteredTickets.length} of ${tickets.length} tickets`;

    if (filteredTickets.length === 0) {
        tableBody.innerHTML = "";
        $("emptyMessage").style.display = "block";
        return;
    }

    $("emptyMessage").style.display = "none";

    tableBody.innerHTML = filteredTickets.map((ticket) => {
        const severityClass = "severity-" + String(ticket.severity || "").toLowerCase();
        const id = escapeHTML(ticket.id);

        const statusOptions = ["Open", "In Progress", "Resolved"]
            .map((status) => `<option${status === ticket.status ? " selected" : ""}>${status}</option>`)
            .join("");

        return `
            <tr>
                <td>
                    <div class="ticket-customer">
                        <strong>${escapeHTML(ticket.customer)}</strong>
                        <small>${escapeHTML(ticket.ticketNo)}</small>
                    </div>
                </td>
                <td>${escapeHTML(ticket.faultType)}</td>
                <td>
                    <span class="severity ${severityClass}">${escapeHTML(ticket.severity)}</span>
                </td>
                <td>${formatDate(ticket.dateCreated)}</td>
                <td>
                    <select class="status-select" data-status-id="${id}" aria-label="Update ticket status">
                        ${statusOptions}
                    </select>
                </td>
                <td>
                    <button class="action-button" data-edit-id="${id}">Edit</button>
                    <button class="action-button delete" data-delete-id="${id}">Delete</button>
                </td>
            </tr>
        `;
    }).join("");
}

// One delegated listener handles every row, so nothing is re-attached on render.
$("ticketTableBody").addEventListener("click", function (event) {
    const editButton = event.target.closest("[data-edit-id]");
    const deleteButton = event.target.closest("[data-delete-id]");

    if (editButton) {
        editTicket(editButton.dataset.editId);
    }

    if (deleteButton) {
        deleteTicket(deleteButton.dataset.deleteId);
    }
});

$("ticketTableBody").addEventListener("change", function (event) {
    const select = event.target.closest("[data-status-id]");

    if (select) {
        updateTicketStatus(select.dataset.statusId, select.value);
    }
});


// ===================================
// UPDATE TICKET STATUS (PATCH)
// ===================================

async function updateTicketStatus(ticketId, newStatus) {
    try {
        const updated = await api("/tickets/" + ticketId, {
            method: "PATCH",
            body: { status: newStatus }
        });

        tickets = tickets.map((item) => (String(item.id) === ticketId ? updated : item));

        // Keep the form in sync if this ticket is being edited.
        if ($("ticketId").value === ticketId) {
            $("status").value = updated.status;
        }

        showToast("Ticket status updated.");

    } catch (error) {
        showToast(error.message);
    }

    // Redraw so the dropdown always shows the real saved status.
    renderTickets();
}


// ===================================
// EDIT A TICKET
// ===================================

function editTicket(ticketId) {
    const ticket = tickets.find((item) => String(item.id) === ticketId);

    if (!ticket) {
        return;
    }

    $("ticketId").value = ticket.id;
    $("customer").value = ticket.customer;
    $("faultType").value = ticket.faultType;
    $("severity").value = ticket.severity;
    $("status").value = ticket.status;
    $("description").value = ticket.description;

    $("formTitle").textContent = `Edit Ticket ${ticket.ticketNo}`;
    $("saveButton").textContent = "Update Ticket →";
    $("cancelEditButton").classList.remove("hidden");

    $("ticketFormSection").scrollIntoView({ behavior: "smooth" });
}


// ===================================
// DELETE A TICKET
// ===================================

async function deleteTicket(ticketId) {
    const ticket = tickets.find((item) => String(item.id) === ticketId);

    if (!ticket || !confirm(`Are you sure you want to delete ticket ${ticket.ticketNo}?`)) {
        return;
    }

    try {
        await api("/tickets/" + ticketId, { method: "DELETE" });

        tickets = tickets.filter((item) => String(item.id) !== ticketId);

        if ($("ticketId").value === ticketId) {
            resetTicketForm();
        }

        renderTickets();
        showToast("Ticket deleted successfully.");

    } catch (error) {
        showToast(error.message);
    }
}


// ===================================
// SEARCH AND FILTERS
// ===================================

$("searchInput").addEventListener("input", renderTickets);
$("statusFilter").addEventListener("change", renderTickets);
$("severityFilter").addEventListener("change", renderTickets);

$("clearFiltersButton").addEventListener("click", function () {
    $("searchInput").value = "";
    $("statusFilter").value = "";
    $("severityFilter").value = "";

    renderTickets();
});


// ===================================
// INITIALISE APPLICATION
// ===================================

resetTicketForm();

if (getToken()) {
    showDashboard();
} else {
    showLogin();
}
