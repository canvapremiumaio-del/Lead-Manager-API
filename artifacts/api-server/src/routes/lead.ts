import { Router, type IRouter } from "express";
import twilio from "twilio";
import leadsStore from "../leads-store";

const router: IRouter = Router();

const GOOGLE_SHEETS_URL =
  "https://script.google.com/macros/s/AKfycbzSzNrOVXMi6JD-HvvxTvLlnk2-EJx_MpoD1G4SpgsV_pXCIzTjc97KhX_EHcTJehY6/exec";

const WHATSAPP_TO = "whatsapp:+923203009777";

router.post("/lead", async (req, res) => {
  const { name, phone, service, income, docs_ready } = req.body;

  const isQualified =
    income >= 50000 &&
    (docs_ready === true || String(docs_ready).toLowerCase() === "yes");
  const status = isQualified ? "Qualified" : "Not Qualified";

  const lead = { name, phone, service, income, docs_ready, status };

  leadsStore.push({ ...lead, created_at: new Date().toISOString() });
  console.log("Lead received:", lead);

  // Send to Google Sheets
  try {
    console.log("Sending to Google Sheets...");
    const sheetsPayload = { ...lead, phone: "'" + phone };
    const response = await fetch(GOOGLE_SHEETS_URL, {
      method: "POST",
      redirect: "follow",
      body: JSON.stringify(sheetsPayload),
    });
    console.log("Google Sheets response status:", response.status);
  } catch (err) {
    console.error("Failed to send to Google Sheets:", err);
  }

  // Send WhatsApp notification via Twilio
  const accountSid = process.env["TWILIO_ACCOUNT_SID"];
  const authToken = process.env["TWILIO_AUTH_TOKEN"];
  const whatsappFrom = process.env["TWILIO_WHATSAPP_NUMBER"];

  if (accountSid && authToken && whatsappFrom) {
    try {
      const client = twilio(accountSid, authToken);

      const message =
        status === "Qualified"
          ? `🔥 New Qualified Lead:\nName: ${name}\nPhone: ${phone}\nService: ${service}\nIncome: ${income}`
          : `❌ New Lead (Not Qualified):\nName: ${name}\nPhone: ${phone}`;

      console.log("Sending WhatsApp notification...");
      const result = await client.messages.create({
        from: whatsappFrom.startsWith("whatsapp:")
          ? whatsappFrom
          : `whatsapp:${whatsappFrom}`,
        to: WHATSAPP_TO,
        body: message,
      });
      console.log("WhatsApp message sent, SID:", result.sid);
    } catch (err) {
      console.error("Failed to send WhatsApp notification:", err);
    }
  } else {
    console.log("Twilio credentials not set — skipping WhatsApp notification");
  }

  res.json({ message: "Lead received", status });
});

export default router;
