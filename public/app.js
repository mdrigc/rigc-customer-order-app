
const $ = s => document.querySelector(s);

$("#year").textContent = new Date().getFullYear();

// Customer order submission
$("#orderForm").onsubmit = async e => {
  e.preventDefault();

  const form = e.currentTarget;
  const button = form.querySelector("button");

  button.disabled = true;
  $("#msg").textContent = "Submitting your order…";

  try {
    const response = await fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(Object.fromEntries(new FormData(form)))
    });

    const data = await response.json();
    if (!response.ok) throw Error(data.error || "Order submission failed.");

    $("#msg").className = "success";
    $("#msg").textContent =
      `Order accepted! Your reference is ${data.orderId}. Save it and wait for your RIGC quotation.`;

    form.reset();
  } catch (error) {
    $("#msg").className = "error";
    $("#msg").textContent = error.message;
  } finally {
    button.disabled = false;
  }
};

// Paystack payment
$("#paymentForm").onsubmit = async e => {
  e.preventDefault();

  const form = e.currentTarget;
  const button = form.querySelector("button");
  const message = $("#paymentMsg");

  button.disabled = true;
  message.className = "";
  message.textContent = "Preparing your secure payment…";

  try {
    const response = await fetch("/api/payment/initialize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        orderId: $("#payOrderId").value.trim(),
        email: $("#payEmail").value.trim()
      })
    });

    const data = await response.json();

    if (!response.ok) {
      throw Error(data.error || "Unable to start payment.");
    }

    if (!data.authorization_url) {
      throw Error("Paystack did not return a payment link.");
    }

    message.textContent = "Redirecting to secure Paystack checkout…";
    window.location.href = data.authorization_url;

  } catch (error) {
    message.className = "error";
    message.textContent = error.message;
    button.disabled = false;
  }
};

// Show payment result after returning from Paystack
const paymentResult = new URLSearchParams(window.location.search);

if (paymentResult.get("payment") === "success") {
  $("#paymentMsg").className = "success";
  $("#paymentMsg").textContent =
    "Payment verified successfully! Thank you for paying RIGC.";
} else if (paymentResult.get("payment") === "failed") {
  $("#paymentMsg").className = "error";
  $("#paymentMsg").textContent =
    "Payment could not be verified. Please contact RIGC before trying again.";
}

// Admin modal
$("#adminOpen").onclick = () => {
  $("#modal").classList.add("show");
  $("#loginpanel").hidden = false;
  $("#dashboard").hidden = true;
  $("#adminmsg").textContent = "";
};

$("#close").onclick = () => $("#modal").classList.remove("show");

$("#modal").onclick = e => {
  if (e.target === $("#modal")) {
    $("#modal").classList.remove("show");
  }
};

// Admin API helper
async function api(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });

  const data = await response.json();

  if (!response.ok) {
    throw Error(data.error || "Request failed.");
  }

  return data;
}

// Admin login
$("#login").onclick = async () => {
  try {
    await api("/api/admin/login", {
      method: "POST",
      body: JSON.stringify({
        username: $("#user").value,
        password: $("#pass").value
      })
    });

    $("#loginpanel").hidden = true;
    $("#dashboard").hidden = false;

    await load();
  } catch (error) {
    $("#adminmsg").className = "error";
    $("#adminmsg").textContent = error.message;
  }
};

// Admin logout
$("#logout").onclick = async () => {
  try {
    await api("/api/admin/logout", {
      method: "POST",
      body: "{}"
    });

    $("#dashboard").hidden = true;
    $("#loginpanel").hidden = false;
  } catch (error) {
    alert(error.message);
  }
};

// Escape text before displaying order information
function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[char]));
}

// Load admin orders
async function load() {
  const orders = await api("/api/admin/orders");

  $("#stats").innerHTML = [
    ["All orders", orders.length],
    ["Payment pending", orders.filter(o => o.paymentStatus === "Pending").length],
    ["In progress", orders.filter(o => o.orderStatus === "In Progress").length],
    ["Completed", orders.filter(o => o.orderStatus === "Completed").length]
  ].map(item =>
    `<span><b>${item[1]}</b>${item[0]}</span>`
  ).join("");

  $("#rows").innerHTML = orders.map(order => `
    <tr>
      <td>
        <b>${esc(order.id)}</b><br>
        ${esc(order.customerName)}<br>
        ${esc(order.email)}<br>
        ${esc(order.whatsapp)}
      </td>
      <td>
        <b>${esc(order.service)}</b>
        <div class="desc">${esc(order.description)}</div>
        ${esc(order.budget)}
      </td>
      <td>${new Date(order.createdAt).toLocaleDateString()}</td>
      <td>
        <input data-amount="${esc(order.id)}"
          value="${esc(order.amount)}" placeholder="Quote">
      </td>
      <td>
        <select data-pay="${esc(order.id)}">
          ${["Pending", "Paid", "Rejected"].map(status =>
            `<option ${status === order.paymentStatus ? "selected" : ""}>${status}</option>`
          ).join("")}
        </select>
      </td>
      <td>
        <select data-status="${esc(order.id)}">
          ${["Received", "In Progress", "Completed", "Cancelled"].map(status =>
            `<option ${status === order.orderStatus ? "selected" : ""}>${status}</option>`
          ).join("")}
        </select>
      </td>
      <td>
        <button class="savebtn" data-save="${esc(order.id)}">Save</button>
      </td>
    </tr>
  `).join("") || "<tr><td colspan='7'>No orders yet.</td></tr>";

  document.querySelectorAll("[data-save]").forEach(button => {
    button.onclick = async () => {
      const id = button.dataset.save;

      try {
        await api("/api/admin/orders/" + encodeURIComponent(id), {
          method: "PATCH",
          body: JSON.stringify({
            amount: $(`[data-amount="${id}"]`).value,
            paymentStatus: $(`[data-pay="${id}"]`).value,
            orderStatus: $(`[data-status="${id}"]`).value
          })
        });

        button.textContent = "Saved";
        await load();

      } catch (error) {
        alert(error.message);
      }
    };
  });
}

// Copy bank account number
$("#copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText("6426364418");
    $("#copy").textContent = "Copied!";
  } catch {
    alert("Please copy the account number manually: 6426364418");
  }
};
