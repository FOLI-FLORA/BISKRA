import { Router, type IRouter } from "express";
import healthRouter from "./health";
import catalogRouter from "./catalog";
import adminRouter from "./admin";
import ordersRouter from "./orders";
import customBouquetRouter from "./custom-bouquet";
import uploadsRouter from "./uploads";

const router: IRouter = Router();

router.use(healthRouter);
router.use(catalogRouter);
router.use(adminRouter);
router.use(ordersRouter);
router.use(customBouquetRouter);
router.use(uploadsRouter);

export default router;
