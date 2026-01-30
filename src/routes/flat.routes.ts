import { Router } from "express";
import { z } from "zod";
import * as flatController from "../controllers/flat.controller";
import { authenticate, validate } from "../middleware";

const router = Router();

// Validation schemas
const createFlatSchema = z.object({
  body: z.object({
    name: z.string().min(1, "Flat name is required"),
    address: z.string().optional(),
    monthlyBudget: z.number().min(0).optional(),
  }),
});

const joinFlatSchema = z.object({
  body: z.object({
    joinCode: z.string().min(1, "Join code is required"),
  }),
});

const updateFlatSchema = z.object({
  body: z.object({
    name: z.string().min(1).optional(),
    address: z.string().optional(),
    monthlyBudget: z.number().min(0).optional(),
  }),
  params: z.object({
    id: z.string().min(1),
  }),
});

// Routes
router.post(
  "/",
  authenticate,
  validate(createFlatSchema),
  flatController.createFlat,
);
router.get("/current", authenticate, flatController.getCurrentFlat);
router.get("/preview/:joinCode", flatController.getFlatPreview);
router.post(
  "/join",
  authenticate,
  validate(joinFlatSchema),
  flatController.joinFlat,
);
router.put(
  "/:id",
  authenticate,
  validate(updateFlatSchema),
  flatController.updateFlat,
);
router.delete("/:id", authenticate, flatController.deleteFlat);
router.post("/:id/leave", authenticate, flatController.leaveFlat);
router.get("/:id/members", authenticate, flatController.getFlatMembers);
router.post("/:id/members/dummy", authenticate, flatController.addDummyMembers);

export default router;
