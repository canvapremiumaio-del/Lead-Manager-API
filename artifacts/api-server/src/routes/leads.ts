import { Router, type IRouter } from "express";

const router: IRouter = Router();

const GOOGLE_SHEETS_URL =
  "https://script.google.com/macros/s/AKfycbzSzNrOVXMi6JD-HvvxTvLlnk2-EJx_MpoD1G4SpgsV_pXCIzTjc97KhX_EHcTJehY6/exec";

interface SheetLead {
  name: string;
  phone: string;
  service: string;
  income: number | string;
  docs_ready: string;
  status: string;
  created_at?: string;
}

router.get("/leads", async (req, res) => {
  try {
    const response = await fetch(GOOGLE_SHEETS_URL, {
      method: "GET",
      redirect: "follow",
    });

    if (!response.ok) {
      throw new Error(`Google Sheets returned status ${response.status}`);
    }

    const text = await response.text();

    let leads: SheetLead[] = [];
    try {
      leads = JSON.parse(text) as SheetLead[];
    } catch {
      console.error("[GET /leads] Could not parse Sheets response:", text.substring(0, 200));
      throw new Error("Invalid JSON from Google Sheets");
    }

    // Clean phone: remove apostrophe prefix added during POST
    leads = leads.map((l) => ({
      ...l,
      phone: String(l.phone).replace(/^'+/, ""),
      income: Number(l.income) || 0,
    }));

    const qualified    = leads.filter((l) => l.status === "Qualified").length;
    const notQualified = leads.filter((l) => l.status !== "Qualified").length;

    res.json({ total: leads.length, qualified, notQualified, leads });
  } catch (err) {
    console.error("[GET /leads] Error:", err);
    res.status(500).json({
      error: "Failed to fetch leads from Google Sheets",
      detail: String(err),
    });
  }
});

export default router;
