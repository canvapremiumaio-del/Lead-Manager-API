import { Router, type IRouter } from "express";

const router: IRouter = Router();

const GOOGLE_SHEETS_URL =
  "https://script.google.com/macros/s/AKfycbxDRj23k_oq_iJj4l69tS9SkeW1JhhUAmwSuDBPZB8p39gPqDul18E5mQId8ESP07Eg/exec";

router.post("/lead", async (req, res) => {
  const { name, phone, service, income, docs_ready } = req.body;

  const isQualified =
    income >= 50000 &&
    (docs_ready === true || String(docs_ready).toLowerCase() === "yes");
  const status = isQualified ? "Qualified" : "Not Qualified";

  const lead = { name, phone, service, income, docs_ready, status };

  console.log("Lead received:", lead);

  try {
    console.log("Sending to Google Sheets...");
    const response = await fetch(GOOGLE_SHEETS_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(lead),
    });
    console.log("Google Sheets response status:", response.status);
  } catch (err) {
    console.error("Failed to send to Google Sheets:", err);
  }

  res.json({ message: "Lead received", status });
});

export default router;
