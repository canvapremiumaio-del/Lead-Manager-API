import { Router, type IRouter } from "express";
import leadsStore from "../leads-store";

const router: IRouter = Router();

router.get("/leads", (req, res) => {
  const qualified = leadsStore.filter((l) => l.status === "Qualified").length;
  const notQualified = leadsStore.filter((l) => l.status !== "Qualified").length;

  res.json({
    total: leadsStore.length,
    qualified,
    notQualified,
    leads: leadsStore,
  });
});

export default router;
