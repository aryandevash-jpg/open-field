import express from "express";
import swaggerUi from "swagger-ui-express";
import { openApiDocument } from "./docs/openapi.js";
import assignmentRoutes from "./modules/assignments/assignment.routes.js";
import collaborationRoutes from "./modules/collaborations/collaboration.routes.js";
import notificationRoutes from "./modules/notifications/notification.routes.js";
import authRoutes from "./modules/auth/auth.routes.js";
import categoryRoutes from "./modules/category/category.routes.js";
import eventRoutes from "./modules/events/event.routes.js";
import organizationRoutes from "./modules/organizations/organization.routes.js";
import reportRoutes from "./modules/reports/report.routes.js";
import uploadRoutes from "./modules/uploads/upload.routes.js";
import feedRoutes from "./modules/feed/feed.routes.js";
import invitationRoutes from "./modules/invitations/invitation.routes.js";
import { errorHandler, notFoundHandler } from "./middleware/error-handler.js";

const app = express();

app.use(express.json());

// Health check
app.get("/health", (req, res) => {
  res.status(200).json({
    success: true,
    message: "OpenField API is running",
  });
});

// Every API router and the prefix it is mounted at. The OpenAPI document
// (src/docs/openapi.ts) and its drift test read this same list.
export const apiRouters = [
  ["/api/v1/auth", authRoutes],
  ["/api/v1/organizations", organizationRoutes],
  ["/api/v1/categories", categoryRoutes],
  ["/api/v1/events", eventRoutes],
  ["/api/v1/reports", reportRoutes],
  ["/api/v1/assignments", assignmentRoutes],
  ["/api/v1/collaborations", collaborationRoutes],
  ["/api/v1/notifications", notificationRoutes],
  ["/api/v1/uploads", uploadRoutes],
  ["/api/v1/feed", feedRoutes],
  ["/api/v1/invitations", invitationRoutes],
] as const;
for (const [prefix, router] of apiRouters) app.use(prefix, router);

// API documentation: Swagger UI at /api/docs, the raw spec at /api/docs/openapi.json.
app.get("/api/docs/openapi.json", (_req, res) => {
  res.json(openApiDocument());
});
app.use("/api/docs", swaggerUi.serve, swaggerUi.setup(undefined, { swaggerOptions: { url: "/api/docs/openapi.json", persistAuthorization: true }, customSiteTitle: "OpenField API" }));

// Must come after all routes.
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
