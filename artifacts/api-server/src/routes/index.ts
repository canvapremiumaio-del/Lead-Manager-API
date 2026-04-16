import { Router, type IRouter } from "express";
import healthRouter from "./health";
import leadRouter from "./lead";
import leadsRouter from "./leads";
import whatsappRouter from "./whatsapp";

const router: IRouter = Router();

router.use(healthRouter);
router.use(leadRouter);
router.use(leadsRouter);
router.use(whatsappRouter);

export default router;
