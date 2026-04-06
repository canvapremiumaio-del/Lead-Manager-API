const express = require("express");
const cors = require("cors");

const app = express();

app.use(cors());
app.use(express.json());

app.post("/lead", async (req, res) => {
  const { name, phone, service, income, docs_ready } = req.body;

  const isQualified =
    income >= 50000 &&
    (docs_ready === true || String(docs_ready).toLowerCase() === "yes");
  const status = isQualified ? "Qualified" : "Not Qualified";

  const lead = { name, phone, service, income, docs_ready, status };

  const webhookUrl = process.env.GOOGLE_SHEETS_WEBHOOK_URL;
  if (webhookUrl) {
    try {
      await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(lead),
      });
    } catch (err) {
      console.error("Failed to send lead to Google Sheets webhook:", err.message);
    }
  }

  res.json({ message: "Lead received", status });
});

app.listen(3000, () => {
  console.log("Server running on port 3000");
});
