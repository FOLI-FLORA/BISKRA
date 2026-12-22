import { Readable } from "stream";
import { RequestProductImageUploadBody, RequestProductImageUploadResponse } from "@workspace/api-zod";
import { Router, type IRouter, type Request, type Response } from "express";
import { db, productsTable } from "@workspace/db";
import { requireAdmin } from "../middlewares/requireAdmin";
import { ObjectNotFoundError, ObjectStorageService } from "../lib/objectStorage";

const router: IRouter = Router();
const objectStorageService = new ObjectStorageService();

router.post("/storage/uploads/request-url", requireAdmin, async (req: Request, res: Response): Promise<void> => {
  const parsed = RequestProductImageUploadBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  try {
    const uploadURL = await objectStorageService.getObjectEntityUploadURL();
    const objectPath = objectStorageService.normalizeObjectEntityPath(uploadURL);
    const protoHeader = req.get("x-forwarded-proto")?.split(",")[0].trim() ?? req.protocol;
    const host = req.get("x-forwarded-host")?.split(",")[0].trim() ?? req.get("host");
    if (!host) {
      res.status(500).json({ error: "Could not determine the public store address." });
      return;
    }
    const imageUrl = `${protoHeader}://${host}/api/storage${objectPath}`;

    res.json(RequestProductImageUploadResponse.parse({ uploadURL, imageUrl }));
  } catch (error) {
    req.log.error({ err: error }, "Could not generate product image upload URL");
    res.status(500).json({ error: "Could not prepare the image upload." });
  }
});

router.get("/storage/objects/*path", async (req: Request, res: Response): Promise<void> => {
  try {
    const rawPath = req.params.path;
    const objectPath = `/objects/${Array.isArray(rawPath) ? rawPath.join("/") : rawPath}`;
    const protocol = req.get("x-forwarded-proto")?.split(",")[0].trim() ?? req.protocol;
    const host = req.get("x-forwarded-host")?.split(",")[0].trim() ?? req.get("host");
    if (!host) {
      res.status(404).json({ error: "Image not found." });
      return;
    }
    const requestedPath = new URL(req.originalUrl, `${protocol}://${host}`).pathname;
    const products = await db.select({ images: productsTable.images }).from(productsTable);
    const isCatalogImage = products.some(({ images }) => images.some((image) => {
      try {
        return new URL(image, `${protocol}://${host}`).pathname === requestedPath;
      } catch {
        return false;
      }
    }));
    if (!isCatalogImage) {
      res.status(404).json({ error: "Image not found." });
      return;
    }

    const file = await objectStorageService.getObjectEntityFile(objectPath);
    const response = await objectStorageService.downloadObject(file, 86400);

    res.status(response.status);
    response.headers.forEach((value, key) => res.setHeader(key, value));
    if (response.body) {
      Readable.fromWeb(response.body as unknown as import("node:stream/web").ReadableStream<Uint8Array>).pipe(res);
    } else {
      res.end();
    }
  } catch (error) {
    if (error instanceof ObjectNotFoundError) {
      res.status(404).json({ error: "Image not found." });
      return;
    }
    req.log.error({ err: error }, "Could not serve product image");
    res.status(500).json({ error: "Could not serve the image." });
  }
});

export default router;
