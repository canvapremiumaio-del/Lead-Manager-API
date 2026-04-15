import { Router, type IRouter } from "express";
import twilio from "twilio";

const router: IRouter = Router();

interface Session {
  step: number;
  name?: string;
  service?: string;
  income?: number;
  docs_ready?: string;
}

const sessions = new Map<string, Session>();

const LEAD_API = "https://lead-manager-api.replit.app/api/lead";
const ADMIN_NUMBER = "whatsapp:+923203009777";

function normalizeFrom(raw: string): string {
  return raw
    .replace(/^whatsapp:\s*\+?/, "whatsapp:+")
    .replace(/\s/g, "");
}

function getPhone(from: string): string {
  return from.replace("whatsapp:", "");
}

async function sendWhatsApp(
  client: twilio.Twilio,
  fromNumber: string,
  to: string,
  body: string
): Promise<void> {
  await client.messages.create({ from: fromNumber, to, body });
}

router.post("/webhook/whatsapp", async (req, res) => {
  const incomingMsg: string = (req.body.Body as string).trim();
  const from: string = normalizeFrom(req.body.From as string);
  const phone = getPhone(from);

  console.log(`[WhatsApp] From: ${from} | Message: "${incomingMsg}"`);

  const accountSid = process.env["TWILIO_ACCOUNT_SID"];
  const authToken = process.env["TWILIO_AUTH_TOKEN"];
  const whatsappFromRaw = process.env["TWILIO_WHATSAPP_NUMBER"] ?? "";
  const whatsappFrom = whatsappFromRaw.startsWith("whatsapp:")
    ? whatsappFromRaw
    : `whatsapp:${whatsappFromRaw}`;

  if (!accountSid || !authToken || !whatsappFromRaw) {
    console.error("Twilio credentials missing");
    res.send("OK");
    return;
  }

  const client = twilio(accountSid, authToken);

  if (!sessions.has(from)) {
    sessions.set(from, { step: 0 });
  }

  const session = sessions.get(from)!;
  let reply = "";

  try {
    if (session.step === 0) {
      session.step = 1;
      reply = "👋 Assalam-o-Alaikum! Aap ka swagat hai.\n\nAap ka naam kya hai?";

    } else if (session.step === 1) {
      session.name = incomingMsg;
      session.step = 2;
      reply = `Shukriya, ${session.name}! 😊\n\nAap kaunsi service mein dil-chasp hain?\n(e.g. Home Loan, Car Loan, Business Loan, Personal Loan)`;

    } else if (session.step === 2) {
      session.service = incomingMsg;
      session.step = 3;
      reply = `Theek hai! ${session.service} ke baare mein baat karte hain. 📋\n\nAap ki maahana aamdani kitni hai? (sirf number likhein, e.g. 60000)`;

    } else if (session.step === 3) {
      const income = parseInt(incomingMsg.replace(/[^0-9]/g, ""), 10);
      if (isNaN(income) || income <= 0) {
        reply = "⚠️ Meherbani karke sirf number likhein, e.g. 60000";
      } else {
        session.income = income;
        session.step = 4;
        reply = "Kya aap ke paas zaroori documents tayyar hain? (Haan / Nahi)";
      }

    } else if (session.step === 4) {
      const lower = incomingMsg.toLowerCase();
      if (!["haan", "nahi", "yes", "no", "ha", "han"].includes(lower)) {
        reply = "⚠️ Meherbani karke sirf 'Haan' ya 'Nahi' likhein.";
      } else {
        session.docs_ready = ["haan", "yes", "ha", "han"].includes(lower) ? "yes" : "no";
        session.step = 5;

        const qualified =
          (session.income ?? 0) >= 50000 && session.docs_ready === "yes";

        const leadPayload = {
          name: session.name,
          phone,
          service: session.service,
          income: session.income,
          docs_ready: session.docs_ready,
        };

        console.log("[WhatsApp] Submitting lead:", leadPayload);

        let leadResult = "";
        try {
          const apiRes = await fetch(LEAD_API, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(leadPayload),
          });
          const data = await apiRes.json() as Record<string, unknown>;
          leadResult = JSON.stringify(data);
          console.log("[WhatsApp] Lead API response:", leadResult);
        } catch (err) {
          console.error("[WhatsApp] Lead API error:", err);
          leadResult = "API error";
        }

        if (qualified) {
          reply =
            `✅ Mubarak ho, ${session.name}! Aap qualify kar gaye hain!\n\n` +
            `Hamari team jald hi aap se rabta karegi. Shukriya! 🎉`;
        } else {
          const reasons: string[] = [];
          if ((session.income ?? 0) < 50000) reasons.push("aamdani Rs 50,000 se kam hai");
          if (session.docs_ready !== "yes") reasons.push("documents tayyar nahi hain");
          reply =
            `😔 Afsos, ${session.name}! Abhi aap qualify nahi kartay kyunki ${reasons.join(" aur ")}.\n\n` +
            `Jab halat behtar hon, hum se dobara rabta karein. Shukriya!`;
        }

        const adminMsg =
          `📩 *Naya Lead Receive Hua!*\n\n` +
          `👤 Naam: ${session.name}\n` +
          `📞 Phone: ${phone}\n` +
          `🏦 Service: ${session.service}\n` +
          `💰 Aamdani: Rs ${session.income?.toLocaleString()}\n` +
          `📄 Documents: ${session.docs_ready === "yes" ? "Tayyar ✅" : "Tayyar nahi ❌"}\n` +
          `🎯 Status: ${qualified ? "QUALIFIED ✅" : "NOT QUALIFIED ❌"}`;

        try {
          await sendWhatsApp(client, whatsappFrom, ADMIN_NUMBER, adminMsg);
          console.log("[WhatsApp] Admin notification sent");
        } catch (err) {
          console.error("[WhatsApp] Admin notification failed:", err);
        }

        sessions.delete(from);
      }

    } else {
      sessions.delete(from);
      reply = "Nayi baat-chit shuru karne ke liye koi bhi message bhejein. 😊";
    }

    await sendWhatsApp(client, whatsappFrom, from, reply);
    console.log(`[WhatsApp] Reply sent: "${reply.substring(0, 60)}..."`);

  } catch (err) {
    console.error("[WhatsApp] Error:", err);
    try {
      await sendWhatsApp(
        client,
        whatsappFrom,
        from,
        "⚠️ Kuch masla aa gaya. Thodi dair baad dobara koshish karein."
      );
    } catch {}
  }

  res.send("OK");
});

export default router;
