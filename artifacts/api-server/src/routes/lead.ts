import { Router, type IRouter } from "express";

const router: IRouter = Router();

router.post("/lead", async (req, res) => {
  const { name, phone, service, income, docs_ready } = req.body;

  const isQualified =
    income >= 50000 &&
    (docs_ready === true || String(docs_ready).toLowerCase() === "yes");
  const status = isQualified ? "Qualified" : "Not Qualified";

  const lead = { name, phone, service, income, docs_ready, status };

  const webhookUrl = process.env["GOOGLE_SHEETS_WEBHOOK_URL"];
  if (webhookUrl) {
    try {
      await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(lead),
      });
    } catch (err) {
      req.log.error({ err }, "Failed to send lead to Google Sheets webhook");
    }
  }

  res.json({ message: "Lead received", status });
});

export default router;
