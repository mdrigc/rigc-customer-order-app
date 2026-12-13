
        let emailSent = false;
        const newAmount = String(order.amount || "").trim();

        if (
          newAmount &&
          newAmount !== previousAmount &&
          order.email &&
          process.env.BREVO_API_KEY
        ) {
          try {
            const response = await fetch(
              "https://api.brevo.com/v3/smtp/email",
              {
                method: "POST",
                headers: {
                  accept: "application/json",
                  "api-key": process.env.BREVO_API_KEY,
                  "content-type": "application/json"
                },
                body: JSON.stringify({
                  sender: {
                    name: "RIGC",
                    email: "bhawk30000@gmail.com"
                  },
                  to: [{ email: order.email }],
                  subject: "Your Quotation from RIGC",
                  textContent:
                    `Hello ${order.customerName || "Customer"},\n\n` +
                    `Your quotation is ready.\n\n` +
                    `Order Reference: ${order.id}\n` +
                    `Service: ${order.service || "Not specified"}\n` +
                    `Quoted Amount: NGN ${newAmount}\n\n` +
                    `To make payment, please visit:\n${SITE_URL}\n\n` +
                    `Use your order reference and email address to continue with payment.\n\n` +
                    `Thank you for choosing RIGC.`
                })
              }
            );

            if (!response.ok) {
              const errorText = await response.text();
              throw new Error(
                `Brevo API ${response.status}: ${errorText}`
              );
            }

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
