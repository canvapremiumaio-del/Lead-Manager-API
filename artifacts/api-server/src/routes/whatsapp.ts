import { Router, type IRouter } from "express";
import twilio from "twilio";

const router: IRouter = Router();

interface Session {
  step: number;
  qualified?: boolean;
  name?: string;
  service?: string;
  income?: number;
  docs_ready?: string;
  consultation_time?: string;
  call_preference?: string;
}

const sessions = new Map<string, Session>();

const LEAD_API = "https://lead-manager-api.replit.app/api/lead";
const ADMIN_NUMBER = "whatsapp:+923059694651";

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

  console.log(`[WhatsApp] From: ${from} | Step: ${sessions.get(from)?.step ?? "new"} | Message: "${incomingMsg}"`);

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

  // ── Routing: two completely separate destinations ──────────────────────────
  const userNumber  = from;            // from req.body.From  → chatbot replies
  const adminNumber = ADMIN_NUMBER;    // hardcoded admin     → notifications only

  if (!sessions.has(from)) {
    sessions.set(from, { step: 0 });
  }

  const session = sessions.get(from)!;

  // A) Chatbot reply → user only
  const sendToUser = async (msg: string) => {
    console.log(`[→ USER]  to: ${userNumber}`);
    await client.messages.create({ from: whatsappFrom, to: userNumber, body: msg });
  };

  // B) Admin alert → admin only (NEVER to user)
  const sendToAdmin = async (msg: string) => {
    console.log(`[→ ADMIN] to: ${adminNumber}`);
    try {
      await client.messages.create({ from: whatsappFrom, to: adminNumber, body: msg });
      console.log("[WhatsApp] Admin notified ✓");
    } catch (err) {
      console.error("[WhatsApp] Admin notification failed:", err);
    }
  };

  try {
    // ─── LEAD COLLECTION STEPS (0–4) ───────────────────────────────────────

    if (session.step === 0) {
      session.step = 1;
      await sendToUser("👋 Assalam-o-Alaikum! Aap ka swagat hai.\n\nAap ka naam kya hai?");

    } else if (session.step === 1) {
      session.name = incomingMsg;
      session.step = 2;
      await sendToUser(
        `Shukriya, ${session.name}! 😊\n\nAap kaunsi service mein dil-chasp hain?\n(e.g. Home Loan, Car Loan, Business Loan, Personal Loan)`
      );

    } else if (session.step === 2) {
      session.service = incomingMsg;
      session.step = 3;
      await sendToUser(
        `Theek hai! ${session.service} ke baare mein baat karte hain. 📋\n\nAap ki maahana aamdani kitni hai? (sirf number likhein, e.g. 60000)`
      );

    } else if (session.step === 3) {
      const income = parseInt(incomingMsg.replace(/[^0-9]/g, ""), 10);
      if (isNaN(income) || income <= 0) {
        await sendToUser("⚠️ Meherbani karke sirf number likhein, e.g. 60000");
      } else {
        session.income = income;
        session.step = 4;
        await sendToUser("Kya aap ke paas zaroori documents tayyar hain? (Haan / Nahi)");
      }

    } else if (session.step === 4) {
      const lower = incomingMsg.toLowerCase();
      if (!["haan", "nahi", "yes", "no", "ha", "han", "nhi"].includes(lower)) {
        await sendToUser("⚠️ Meherbani karke sirf 'Haan' ya 'Nahi' likhein.");
        res.send("OK");
        return;
      }

      session.docs_ready = ["haan", "yes", "ha", "han"].includes(lower) ? "yes" : "no";

      const qualified =
        (session.income ?? 0) >= 50000 && session.docs_ready === "yes";
      session.qualified = qualified;

      // Submit lead to API
      const leadPayload = {
        name: session.name,
        phone,
        service: session.service,
        income: session.income,
        docs_ready: session.docs_ready,
      };

      console.log("[WhatsApp] Submitting lead:", leadPayload);
      try {
        const apiRes = await fetch(LEAD_API, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(leadPayload),
        });
        const data = await apiRes.json();
        console.log("[WhatsApp] Lead API response:", JSON.stringify(data));
      } catch (err) {
        console.error("[WhatsApp] Lead API error:", err);
      }

      if (qualified) {
        session.step = 5;
        await sendToUser(
          `✅ Mubarak ho, ${session.name}! Aap qualify kar gaye hain! 🎉\n\n` +
          `Aap consultation kab lena chahte hain?\n\n` +
          `1️⃣ Today\n2️⃣ Tomorrow\n3️⃣ This week`
        );
      } else {
        session.step = 8;
        const reasons: string[] = [];
        if ((session.income ?? 0) < 50000) reasons.push("aamdani Rs 50,000 se kam hai");
        if (session.docs_ready !== "yes") reasons.push("documents tayyar nahi hain");

        await sendToUser(
          `😔 ${session.name}, aap abhi eligible nahi hain kyunki ${reasons.join(" aur ")}.\n\n` +
          `Lekin fikar na karein — future mein hum aap ki zaroor help kar sakte hain. 🤝\n\n` +
          `Kya aap *free consultation* lena chahenge taake hum aap ko sahi raasta batayein?`
        );

        await sendToAdmin(
          `📩 *Naya Lead — NOT QUALIFIED*\n\n` +
          `👤 Naam: ${session.name}\n` +
          `📞 Phone: ${phone}\n` +
          `🏦 Service: ${session.service}\n` +
          `💰 Aamdani: Rs ${session.income?.toLocaleString()}\n` +
          `📄 Documents: ${session.docs_ready === "yes" ? "Tayyar ✅" : "Tayyar nahi ❌"}\n` +
          `🎯 Status: NOT QUALIFIED ❌\n` +
          `❗Reason: ${reasons.join(", ")}`
        );
      }

    // ─── QUALIFIED FLOW (steps 5–7) ────────────────────────────────────────

    } else if (session.step === 5) {
      const lower = incomingMsg.toLowerCase();
      if (lower.includes("today") || incomingMsg === "1") {
        session.consultation_time = "Today";
      } else if (lower.includes("tomorrow") || incomingMsg === "2") {
        session.consultation_time = "Tomorrow";
      } else if (lower.includes("week") || incomingMsg === "3") {
        session.consultation_time = "This week";
      } else {
        session.consultation_time = incomingMsg;
      }
      session.step = 6;
      await sendToUser(
        `Theek hai, *${session.consultation_time}* note kar liya! 📅\n\n` +
        `Aap kya prefer karenge?\n\n` +
        `1️⃣ WhatsApp Call\n2️⃣ Phone Call`
      );

    } else if (session.step === 6) {
      const lower = incomingMsg.toLowerCase();
      if (lower.includes("whatsapp") || incomingMsg === "1") {
        session.call_preference = "WhatsApp Call";
      } else if (lower.includes("phone") || incomingMsg === "2") {
        session.call_preference = "Phone Call";
      } else {
        session.call_preference = incomingMsg;
      }
      session.step = 7;
      await sendToUser(
        `Perfect! *${session.call_preference}* arrange karte hain. 📞\n\n` +
        `Kya main aapko *abhi* hamary expert se connect kar doon?`
      );

    } else if (session.step === 7) {
      const lower = incomingMsg.toLowerCase();
      const saidYes = ["haan", "yes", "ha", "han", "ok", "okay", "sure", "zaroor"].some(w =>
        lower.includes(w)
      );

      if (saidYes) {
        await sendToUser(
          `✅ *Our expert will contact you shortly!*\n\n` +
          `Shukriya, ${session.name}! Aap ka waqt nikalne ka bahut shukriya. 🙏\n` +
          `Hamara team jald hi aap se rabta karega.`
        );

        await sendToAdmin(
          `🔥 *Hot Lead Ready to Close!*\n\n` +
          `👤 Naam: ${session.name}\n` +
          `📞 Phone: ${phone}\n` +
          `🏦 Service: ${session.service}\n` +
          `💰 Aamdani: Rs ${session.income?.toLocaleString()}\n` +
          `📄 Documents: Tayyar ✅\n` +
          `📅 Consultation: ${session.consultation_time}\n` +
          `📞 Preferred Call: ${session.call_preference}\n` +
          `✅ Expert se connect karna hai — ABHI CALL KAREIN!`
        );
      } else {
        await sendToUser(
          `Koi baat nahi! 😊 Jab bhi tayyar hon, hum se rabta karein.\n\n` +
          `Shukriya, ${session.name}! 🙏`
        );

        await sendToAdmin(
          `📩 *Qualified Lead — Later Connect*\n\n` +
          `👤 Naam: ${session.name}\n` +
          `📞 Phone: ${phone}\n` +
          `🏦 Service: ${session.service}\n` +
          `💰 Aamdani: Rs ${session.income?.toLocaleString()}\n` +
          `📅 Consultation: ${session.consultation_time}\n` +
          `📞 Preferred Call: ${session.call_preference}\n` +
          `⏳ Abhi connect nahi chahte — baad mein follow-up karein`
        );
      }
      sessions.delete(from);

    // ─── NOT QUALIFIED FOLLOW-UP (step 8) ──────────────────────────────────

    } else if (session.step === 8) {
      const lower = incomingMsg.toLowerCase();
      const saidYes = ["haan", "yes", "ha", "han", "ok", "okay", "sure", "zaroor"].some(w =>
        lower.includes(w)
      );

      if (saidYes) {
        await sendToUser(
          `Zaroor! Hamara expert aap se free consultation ke liye rabta karega. 😊\n\n` +
          `Aap ka waqt nikalne ka shukriya, ${session.name}! 🙏`
        );

        await sendToAdmin(
          `📩 *Not Qualified — Free Consultation Requested*\n\n` +
          `👤 Naam: ${session.name}\n` +
          `📞 Phone: ${phone}\n` +
          `🏦 Service: ${session.service}\n` +
          `💰 Aamdani: Rs ${session.income?.toLocaleString()}\n` +
          `📄 Documents: ${session.docs_ready === "yes" ? "Tayyar ✅" : "Tayyar nahi ❌"}\n` +
          `🤝 Free consultation ke liye raazi hain — follow-up karein`
        );
      } else {
        await sendToUser(
          `Theek hai! Jab bhi zaroorat ho, hum yahaan hain. 😊\n\n` +
          `Shukriya, ${session.name}! 🙏`
        );
      }
      sessions.delete(from);

    } else {
      sessions.delete(from);
      await sendToUser("Nayi baat-chit shuru karne ke liye koi bhi message bhejein. 😊");
    }

  } catch (err) {
    console.error("[WhatsApp] Error:", err);
    try {
      await sendToUser("⚠️ Kuch masla aa gaya. Thodi dair baad dobara koshish karein.");
    } catch {}
  }

  res.send("OK");
});

export default router;
