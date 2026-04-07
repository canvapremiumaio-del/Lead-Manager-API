import { Router, type IRouter } from "express";
import twilio from "twilio";

const router: IRouter = Router();

router.post("/webhook/whatsapp", async (req, res) => {
  const incomingMsg: string = req.body.Body;
  const from: string = (req.body.From as string)
    .replace(/^whatsapp:\s*\+?/, "whatsapp:+")
    .replace(/\s/g, "");

  console.log("Incoming WhatsApp message from:", from);
  console.log("Message:", incomingMsg);

  const openaiApiKey = process.env["OPENAI_API_KEY"];
  const accountSid = process.env["TWILIO_ACCOUNT_SID"];
  const authToken = process.env["TWILIO_AUTH_TOKEN"];
  const whatsappFrom = process.env["TWILIO_WHATSAPP_NUMBER"];

  if (!openaiApiKey) {
    console.error("OPENAI_API_KEY is not set");
    res.send("OK");
    return;
  }

  if (!accountSid || !authToken || !whatsappFrom) {
    console.error("Twilio credentials are not set");
    res.send("OK");
    return;
  }

  let reply = "";

  // Get AI reply from OpenRouter
  try {
    console.log("Sending message to AI...");
    const aiResponse = await fetch(
      "https://openrouter.ai/api/v1/chat/completions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${openaiApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "openai/gpt-3.5-turbo",
          messages: [
            {
              role: "system",
              content:
                "You are a professional sales assistant. Ask user about service, income, and documents.",
            },
            { role: "user", content: incomingMsg },
          ],
        }),
      },
    );

    const data = (await aiResponse.json()) as {
      choices: { message: { content: string } }[];
    };
    reply = data.choices[0].message.content;
    console.log("AI reply:", reply);
  } catch (err) {
    console.error("Failed to get AI reply:", err);
    reply = "Sorry, I could not process your message. Please try again.";
  }

  // Send reply back via Twilio
  try {
    const client = twilio(accountSid, authToken);
    const fromNumber = whatsappFrom.startsWith("whatsapp:")
      ? whatsappFrom
      : `whatsapp:${whatsappFrom}`;

    await client.messages.create({
      from: fromNumber,
      to: from,
      body: reply,
    });
    console.log("Reply sent to:", from);
  } catch (err) {
    console.error("Failed to send WhatsApp reply:", err);
  }

  res.send("OK");
});

export default router;
