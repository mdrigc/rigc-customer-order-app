
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const nodemailer = require("nodemailer");

const PORT = process.env.PORT || 3000;
const USER = process.env.ADMIN_USER || "admin";
const PASS = process.env.ADMIN_PASSWORD;
const PAYSTACK_SECRET = process.env.PAYSTACK_SECRET_KEY;
const SITE_URL = "https://rigc-customer-order-app.onrender.com";
const DATA = path.join(__dirname, "data.json");
const PUB = path.join(__dirname, "public");
const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: process.env.GMAIL_USER,
    pass: process.env.GMAIL_APP_PASSWORD
  }
});

function db() {
  try {
    const d = JSON.parse(fs.readFileSync(DATA, "utf8"));
    return { orders: d.orders || [], sessions: d.sessions || [] };
  } catch {
    return { orders: [], sessions: [] };
  }
}

function save(d) {
  fs.writeFileSync(DATA, JSON.stringify(d, null, 2));
}

function out(res, status, data, type = "application/json; charset=utf-8") {
  res.writeHead(status, {
    "Content-Type": type,
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store"
  });
  res.end(type.startsWith("application/json") ? JSON.stringify(data) : data);
}

function read(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", chunk => {
      body += chunk;
      if (body.length > 1000000) {
        reject(Error("Request too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(body || "{}"));
      } catch {
        reject(Error("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

function token(req) {
  return (req.headers.cookie || "")
    .split(";")
    .map(x => x.trim())
    .find(x => x.startsWith("rigc_session="))
    ?.split("=")[1];
}

function auth(req) {
  const t = token(req);
  return !!t && db().sessions.some(
    s => s.token === t && s.expires > Date.now()
  );
}

function nairaToKobo(value) {
  const amount = String(value || "").trim();
  if (!/^\d+(\.\d{1,2})?$/.test(amount)) return null;

  const parts = amount.split(".");
  const naira = Number(parts[0]);
  const kobo = Number((parts[1] || "").padEnd(2, "0"));
  const total = naira * 100 + kobo;

  return Number.isSafeInteger(total) && total >= 5000 ? total : null;
}

async function paystackRequest(url, options = {}) {
  if (!PAYSTACK_SECRET) throw Error("Paystack secret key is not configured.");

  const response = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${PAYSTACK_SECRET}`,
      "Content-Type": "application/json"
    }
  });

  const result = await response.json();

  if (!response.ok || !result.status) {
    throw Error(result.message || "Paystack request failed.");
  }

  return result.data;
}

async function verifyPayment(reference) {
  const data = await paystackRequest(
    "https://api.paystack.co/transaction/verify/" + encodeURIComponent(reference)
  );

  const d = db();
  const order = d.orders.find(o => o.paymentReference === reference);

  if (!order) throw Error("Payment reference does not match an order.");

  const expectedAmount = Number(order.paymentAmountKobo);

  if (
    data.status !== "success" ||
    data.reference !== reference ||
    data.currency !== "NGN" ||
    data.amount !== expectedAmount ||
    String(data.customer?.email || "").toLowerCase() !== order.email.toLowerCase()
  ) {
    throw Error("Payment could not be verified. Please contact RIGC.");
  }

  order.paymentStatus = "Paid";
  order.paidAt = data.paid_at || new Date().toISOString();
  save(d);

  return order;
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, "http://localhost");

  try {
    if (req.method === "POST" && u.pathname === "/api/orders") {
      const x = await read(req);

      for (const f of ["customerName", "email", "whatsapp", "service", "description"]) {
        if (typeof x[f] !== "string" || !x[f].trim()) {
          return out(res, 400, { error: "Missing " + f });
        }
      }

      if (
        x.description.length > 5000 ||
        x.customerName.length > 120 ||
        x.email.length > 254
      ) {
        return out(res, 400, { error: "Field too long" });
      }

      const d = db();
      const order = {
        id: "RIGC-" + crypto.randomBytes(4).toString("hex").toUpperCase(),
        customerName: x.customerName.trim(),
        email: x.email.trim(),
        whatsapp: x.whatsapp.trim(),
        service: x.service.trim(),
        description: x.description.trim(),
        budget: String(x.budget || "").slice(0, 80),
        amount: "",
        paymentStatus: "Pending",
        orderStatus: "Received",
        createdAt: new Date().toISOString()
      };

      d.orders.unshift(order);
      save(d);

      return out(res, 201, {
        message: "Order received",
        orderId: order.id
      });
    }

    if (req.method === "POST" && u.pathname === "/api/payment/initialize") {
      const x = await read(req);

      if (typeof x.orderId !== "string" || typeof x.email !== "string") {
        return out(res, 400, { error: "Enter your order reference and email." });
      }

      const d = db();
      const order = d.orders.find(o => o.id === x.orderId.trim());

      if (!order || order.email.toLowerCase() !== x.email.trim().toLowerCase()) {
        return out(res, 404, { error: "Order not found. Check your reference and email." });
      }

      if (order.paymentStatus === "Paid") {
        return out(res, 400, { error: "This order has already been paid." });
      }

      const amountKobo = nairaToKobo(order.amount);

      if (!amountKobo) {
        return out(res, 400, {
          error: "Your quotation is not ready or is below Paystack's ₦50 minimum. Please contact RIGC."
        });
      }

      const reference = "RIGC-" + crypto.randomBytes(12).toString("hex");

      const payment = await paystackRequest(
        "https://api.paystack.co/transaction/initialize",
        {
          method: "POST",
          body: JSON.stringify({
            email: order.email,
            amount: amountKobo,
            currency: "NGN",
            reference,
            callback_url: SITE_URL + "/payment/callback"
          })
        }
      );

      order.paymentReference = payment.reference;
      order.paymentAmountKobo = amountKobo;
      save(d);

      return out(res, 200, {
        authorization_url: payment.authorization_url
      });
    }

    if (req.method === "GET" && u.pathname === "/payment/callback") {
      const reference = u.searchParams.get("reference");

      if (!reference) {
        res.writeHead(302, { Location: "/?payment=failed" });
        return res.end();
      }

      try {
        await verifyPayment(reference);
        res.writeHead(302, {
          Location: "/?payment=success&reference=" + encodeURIComponent(reference)
        });
        return res.end();
      } catch (error) {
        console.error("Payment verification:", error.message);
        res.writeHead(302, { Location: "/?payment=failed" });
        return res.end();
      }
    }

    if (req.method === "POST" && u.pathname === "/api/admin/login") {
      const x = await read(req);

      if (!PASS || x.username !== USER || x.password !== PASS) {
        return out(res, 401, { error: "Invalid login" });
      }

      const d = db();
      const t = crypto.randomBytes(32).toString("hex");

      d.sessions = d.sessions.filter(s => s.expires > Date.now());
      d.sessions.push({ token: t, expires: Date.now() + 28800000 });
      save(d);

      res.writeHead(200, {
        "Content-Type": "application/json",
        "Set-Cookie": `rigc_session=${t}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=28800`
      });
      return res.end(JSON.stringify({ message: "Logged in" }));
    }

    if (req.method === "POST" && u.pathname === "/api/admin/logout") {
      const d = db();
      const t = token(req);

      d.sessions = d.sessions.filter(s => s.token !== t);
      save(d);

      res.writeHead(200, {
        "Set-Cookie": "rigc_session=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0",
        "Content-Type": "application/json"
      });
      return res.end("{}");
    }

    
    if (u.pathname.startsWith("/api/admin/")) {
      if (!auth(req)) return out(res, 401, { error: "Please log in" });

      if (req.method === "GET" && u.pathname === "/api/admin/orders") {
        return out(res, 200, db().orders);
      }

      if (req.method === "PATCH" && u.pathname.startsWith("/api/admin/orders/")) {
        const x = await read(req);
        const id = decodeURIComponent(u.pathname.split("/").pop());
        const d = db();
        const order = d.orders.find(o => o.id === id);

        if (!order) return out(res, 404, { error: "Order not found" });

        const previousAmount = String(order.amount || "").trim();

        if (["Pending", "Rejected"].includes(x.paymentStatus) &&
            order.paymentStatus !== "Paid") {
          order.paymentStatus = x.paymentStatus;
        }

        if (["Received", "In Progress", "Completed", "Cancelled"].includes(x.orderStatus)) {
          order.orderStatus = x.orderStatus;
        }

        if (typeof x.amount === "string" && x.amount.length < 40) {
          order.amount = x.amount.trim();
        }

        save(d);

        let emailSent = false;
        const newAmount = String(order.amount || "").trim();

        if (
          newAmount &&
          newAmount !== previousAmount &&
          order.email &&
          process.env.GMAIL_USER &&
          process.env.GMAIL_APP_PASSWORD
        ) {
          try {
            await transporter.sendMail({
              from: process.env.GMAIL_USER,
              to: order.email,
              subject: "Your Quotation from RIGC",
              text:
                `Hello ${order.customerName || "Customer"},\n\n` +
                `Your quotation is ready.\n\n` +
                `Order Reference: ${order.id}\n` +
                `Service: ${order.service || "Not specified"}\n` +
                `Quoted Amount: NGN ${newAmount}\n\n` +
                `To make payment, please visit:\n${SITE_URL}\n\n` +
                `Use your order reference and email address to continue with payment.\n\n` +
                `Thank you for choosing RIGC.`
            });

            emailSent = true;
          } catch (error) {
            console.error("Quotation email failed:", error.message);
          }
        }

        return out(res, 200, {
          order,
          emailSent,
          message: emailSent
            ? "Quotation saved and email sent."
            : "Quotation saved. Email was not sent."
        });
      }
    }


    const rel = u.pathname === "/" ? "index.html" : decodeURIComponent(u.pathname.slice(1));
    const fp = path.resolve(PUB, rel);

    if (!fp.startsWith(path.resolve(PUB) + path.sep) &&
        fp !== path.resolve(PUB)) {
      return out(res, 403, "Forbidden", "text/plain");
    }

    fs.readFile(fp, (error, data) => {
      if (error) return out(res, 404, "Not found", "text/plain");

      const types = {
        ".html": "text/html; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".js": "text/javascript; charset=utf-8"
      };

      out(res, 200, data, types[path.extname(fp)] || "application/octet-stream");
    });

  } catch (error) {
    console.error(error);
    out(res, 400, { error: error.message || "Request failed" });
  }
});

server.listen(PORT, () => {
  console.log("RIGC Pro running on port " + PORT);
});
