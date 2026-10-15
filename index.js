// ===================================
// BSS NOC TICKET TRACKER
// ===================================

const STORAGE_KEY = "bssNocTickets";
const LOGIN_KEY = "bssNocLoggedIn";

const $ = (id) => document.getElementById(id);

let tickets = loadTickets();
let toastTimer;


// ===================================
// LOAD AND SAVE TICKETS
// ===================================

function loadTickets() {
    try {
        const savedTickets = localStorage.getItem(STORAGE_KEY);

        if (!savedTickets) {
            return [];
        }

        const parsedTickets = JSON.parse(savedTickets);

        return Array.isArray(parsedTickets) ? parsedTickets : [];

    } catch (error) {
        console.error("Unable to load tickets:", error);
        return [];
    }
}


function saveTickets() {
    try {
        localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify(tickets)
        );

        return true;

    } catch (error) {
        console.error("Unable to save tickets:", error);

        showToast(
            "Could not save tickets. Check your browser storage."
        );

        return false;
    }
}


// ===================================
// HELPER FUNCTIONS
// ===================================

function generateTicketId() {
    return "NOC-" + Date.now().toString().slice(-8);
}


function escapeHTML(value = "") {
    const characters = {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    };

    return String(value).replace(
        /[&<>"']/g,
        character => characters[character]
    );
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

    toastTimer = setTimeout(() => {
        toast.classList.remove("show");
    }, 2800);
}


// ===================================
// LOGIN AND LOGOUT
// ===================================

function showDashboard() {
    $("loginPage").classList.add("hidden");
    $("dashboardPage").classList.remove("hidden");

    renderTickets();
}


function showLogin() {
    $("dashboardPage").classList.add("hidden");
    $("loginPage").classList.remove("hidden");
}


$("loginForm").addEventListener("submit", function (event) {
    event.preventDefault();

    const username = $("username").value.trim();
    const password = $("password").value;

    if (
        username === "admin" &&
        password === "admin123"
    ) {
        sessionStorage.setItem(LOGIN_KEY, "true");

        $("loginError").textContent = "";

        showDashboard();

    } else {
        $("loginError").textContent =
            "Incorrect username or password.";
    }
});


$("logoutButton").addEventListener("click", function () {
    sessionStorage.removeItem(LOGIN_KEY);

    showLogin();

    $("loginForm").reset();

    showToast("You have logged out.");
});


// ===================================
// NAVIGATION
// ===================================

document.querySelectorAll(".nav-link").forEach(link => {

    link.addEventListener("click", function () {

        document.querySelectorAll(".nav-link").forEach(item => {
            item.classList.remove("active");
        });

        this.classList.add("active");
    });

});


$("newTicketButton").addEventListener("click", function () {

    $("ticketFormSection").scrollIntoView({
        behavior: "smooth"
    });

    $("customer").focus({ preventScroll: true });

});


// ===================================
// CREATE AND UPDATE TICKETS
// ===================================

$("ticketForm").addEventListener("submit", function (event) {

    event.preventDefault();

    const ticketId = $("ticketId").value;

    const existingTicket = tickets.find(
        ticket => ticket.id === ticketId
    );

    const customer = $("customer").value.trim();
    const faultType = $("faultType").value;
    const severity = $("severity").value;
    const status = $("status").value;
    const description = $("description").value.trim();


    // Validate required fields.

    if (
        !customer ||
        !faultType ||
        !severity ||
        !description
    ) {
        showToast("Please complete all required fields.");
        return;
    }


    const ticket = {
        id: ticketId || generateTicketId(),

        customer: customer,

        faultType: faultType,

        severity: severity,

        status: status,

        description: description,

        dateCreated: existingTicket
            ? existingTicket.dateCreated
            : new Date().toISOString(),

        dateUpdated: new Date().toISOString()
    };


    // Update an existing ticket.

    if (existingTicket) {

        tickets = tickets.map(item =>
            item.id === ticketId ? ticket : item
        );

    } else {

        // Add a new ticket to the beginning of the list.

        tickets.unshift(ticket);

    }


    if (saveTickets()) {

        renderTickets();

        resetTicketForm();

        showToast(
            existingTicket
                ? "Ticket updated successfully."
                : "Ticket logged successfully."
        );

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


$("clearFormButton").addEventListener("click", function () {

    // Wait for the browser to complete its native form reset.
    setTimeout(resetTicketForm, 0);

});


$("cancelEditButton").addEventListener("click", resetTicketForm);


// ===================================
// DISPLAY AND FILTER TICKETS
// ===================================

function renderTickets() {

    const searchTerm = $("searchInput").value
        .trim()
        .toLowerCase();

    const selectedStatus = $("statusFilter").value;

    const selectedSeverity = $("severityFilter").value;


    const filteredTickets = tickets.filter(ticket => {

        const searchableText = [
            ticket.id,
            ticket.customer,
            ticket.faultType,
            ticket.severity,
            ticket.status,
            ticket.description
        ].join(" ").toLowerCase();


        const matchesSearch =
            searchableText.includes(searchTerm);

        const matchesStatus =
            !selectedStatus ||
            ticket.status === selectedStatus;

        const matchesSeverity =
            !selectedSeverity ||
            ticket.severity === selectedSeverity;


        return (
            matchesSearch &&
            matchesStatus &&
            matchesSeverity
        );

    });


    updateStatistics();

    updateTicketTable(filteredTickets);

}


// ===================================
// UPDATE DASHBOARD STATISTICS
// ===================================

function updateStatistics() {

    $("totalTickets").textContent = tickets.length;


    $("openTickets").textContent = tickets.filter(
        ticket => ticket.status === "Open"
    ).length;


    $("progressTickets").textContent = tickets.filter(
        ticket => ticket.status === "In Progress"
    ).length;


    $("resolvedTickets").textContent = tickets.filter(
        ticket => ticket.status === "Resolved"
    ).length;


    $("ticketCount").textContent =
        `${tickets.length} ${
            tickets.length === 1 ? "ticket" : "tickets"
        }`;

}


// ===================================
// RENDER THE TICKET TABLE
// ===================================

function updateTicketTable(filteredTickets) {

    const tableBody = $("ticketTableBody");

    const emptyMessage = $("emptyMessage");


    $("tableSummary").textContent =
        `Showing ${filteredTickets.length} of ${tickets.length} tickets`;


    if (filteredTickets.length === 0) {

        tableBody.innerHTML = "";

        emptyMessage.style.display = "block";

        return;

    }


    emptyMessage.style.display = "none";


    tableBody.innerHTML = filteredTickets.map(ticket => {

        const severityClass =
            "severity-" + ticket.severity.toLowerCase();

        let statusClass = "status-open";

        if (ticket.status === "In Progress") {
            statusClass = "status-progress";
        }

        if (ticket.status === "Resolved") {
            statusClass = "status-resolved";
        }


        return `
            <tr>

                <td>
                    <div class="ticket-customer">

                        <strong>
                            ${escapeHTML(ticket.customer)}
                        </strong>

                        <small>
                            ${escapeHTML(ticket.id)}
                        </small>

                    </div>
                </td>


                <td>
                    ${escapeHTML(ticket.faultType)}
                </td>


                <td>
                    <span class="severity ${severityClass}">
                        ${escapeHTML(ticket.severity)}
                    </span>
                </td>


                <td>
                    ${formatDate(ticket.dateCreated)}
                </td>


                <td>
                    <select
                        class="status-select"
                        data-status-id="${escapeHTML(ticket.id)}"
                        aria-label="Update ticket status"
                    >

                        <option
                            ${ticket.status === "Open" ? "selected" : ""}
                        >
                            Open
                        </option>

                        <option
                            ${ticket.status === "In Progress" ? "selected" : ""}
                        >
                            In Progress
                        </option>

                        <option
                            ${ticket.status === "Resolved" ? "selected" : ""}
                        >
                            Resolved
                        </option>

                    </select>
                </td>


                <td>
                    <button
                        class="action-button"
                        data-edit-id="${escapeHTML(ticket.id)}"
                    >
                        Edit
                    </button>

                    <button
                        class="action-button delete"
                        data-delete-id="${escapeHTML(ticket.id)}"
                    >
                        Delete
                    </button>
                </td>

            </tr>
        `;

    }).join("");


    // Attach status-change events.

    tableBody.querySelectorAll("[data-status-id]")
        .forEach(select => {

            select.addEventListener("change", function () {

                updateTicketStatus(
                    this.dataset.statusId,
                    this.value
                );

            });

        });


    // Attach edit events.

    tableBody.querySelectorAll("[data-edit-id]")
        .forEach(button => {

            button.addEventListener("click", function () {

                editTicket(this.dataset.editId);

            });

        });


    // Attach delete events.

    tableBody.querySelectorAll("[data-delete-id]")
        .forEach(button => {

            button.addEventListener("click", function () {

                deleteTicket(this.dataset.deleteId);

            });

        });

}


// ===================================
// UPDATE TICKET STATUS
// ===================================

function updateTicketStatus(ticketId, newStatus) {

    const originalTickets = tickets;

    tickets = tickets.map(ticket => {

        if (ticket.id === ticketId) {

            return {
                ...ticket,
                status: newStatus,
                dateUpdated: new Date().toISOString()
            };

        }

        return ticket;

    });


    if (saveTickets()) {

        renderTickets();

        showToast("Ticket status updated.");

    } else {

        tickets = originalTickets;

        renderTickets();

    }

}


// ===================================
// EDIT A TICKET
// ===================================

function editTicket(ticketId) {

    const ticket = tickets.find(
        item => item.id === ticketId
    );

    if (!ticket) {
        return;
    }


    $("ticketId").value = ticket.id;

    $("customer").value = ticket.customer;

    $("faultType").value = ticket.faultType;

    $("severity").value = ticket.severity;

    $("status").value = ticket.status;

    $("description").value = ticket.description;


    $("formTitle").textContent =
        `Edit Ticket ${ticket.id}`;

    $("saveButton").textContent = "Update Ticket →";

    $("cancelEditButton").classList.remove("hidden");


    $("ticketFormSection").scrollIntoView({
        behavior: "smooth"
    });

}


// ===================================
// DELETE A TICKET
// ===================================

function deleteTicket(ticketId) {

    const ticket = tickets.find(
        item => item.id === ticketId
    );

    if (!ticket) {
        return;
    }


    const confirmed = confirm(
        `Are you sure you want to delete ticket ${ticket.id}?`
    );


    if (!confirmed) {
        return;
    }


    const originalTickets = tickets;

    tickets = tickets.filter(
        item => item.id !== ticketId
    );


    if (saveTickets()) {

        if ($("ticketId").value === ticketId) {
            resetTicketForm();
        }

        renderTickets();

        showToast("Ticket deleted successfully.");

    } else {

        tickets = originalTickets;

        renderTickets();

    }

}


// ===================================
// SEARCH AND FILTERS
// ===================================

$("searchInput").addEventListener(
    "input",
    renderTickets
);


$("statusFilter").addEventListener(
    "change",
    renderTickets
);


$("severityFilter").addEventListener(
    "change",
    renderTickets
);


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

if (sessionStorage.getItem(LOGIN_KEY) === "true") {

    showDashboard();

} else {

    showLogin();

}