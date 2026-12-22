import app from "./app";
import { logger } from "./lib/logger";
import { ensureBouquetDuJourCategory } from "./lib/catalog-defaults";
import { verifyFirebaseConnection } from "./lib/firebase";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

void verifyFirebaseConnection()
  .then(() => logger.info("Firebase Realtime Database connection verified"))
  .catch((err: unknown) => {
    const reason = err instanceof Error ? err.message : "Unknown connection error.";
    logger.error({ reason }, "Firebase Realtime Database connection failed");
  });

void ensureBouquetDuJourCategory()
  .then(() => {
    app.listen(port, (err) => {
      if (err) {
        logger.error({ err }, "Error listening on port");
        process.exit(1);
      }

      logger.info({ port }, "Server listening");
    });
  })
  .catch((err: unknown) => {
    logger.error({ err }, "Could not initialize the default catalog category");
    process.exit(1);
  });
