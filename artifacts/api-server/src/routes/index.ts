import { Router, type IRouter } from "express";
import healthRouter from "./health";
import authRouter from "./auth";
import catalogRouter from "./catalog";
import adminRouter from "./admin";
import ordersRouter from "./orders";
import customBouquetRouter from "./custom-bouquet";
import uploadsRouter from "./uploads";

const router: IRouter = Router();

router.use(healthRouter);
router.use(authRouter);
router.use(catalogRouter);
router.use(adminRouter);
router.use(ordersRouter);
router.use(customBouquetRouter);
router.use(uploadsRouter);

export default router;
