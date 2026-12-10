import { asyncHandler } from '../utils/asyncHandler.js';
import * as itemService from '../services/itemService.js';
import { getItemAvailability } from '../services/availabilityService.js';
import { db } from '../db/index.js';
import { reviews, users } from '../db/schema.js';
import { count, desc, eq } from 'drizzle-orm';

export const listItems = asyncHandler(async (req, res) => {
  const result = await itemService.listPublicItems(req.query);
  res.json({ success: true, ...result });
});

export const getMyItems = asyncHandler(async (req, res) => {
  const rows = await itemService.listMyItems(req.user.id);
  res.json({ success: true, data: rows });
});

export const getItemById = asyncHandler(async (req, res) => {
  const item = await itemService.getItemDetail(Number(req.params.id));
  res.json({ success: true, data: item });
});

export const getSimilarItems = asyncHandler(async (req, res) => {
  const similar = await itemService.getSimilarItems(Number(req.params.id));
  res.json({ success: true, data: similar });
});

export const getPriceSuggestion = asyncHandler(async (req, res) => {
  const categoryId = Number(req.query.categoryId);
  const location = typeof req.query.location === 'string' ? req.query.location : undefined;
  const suggestion = await itemService.getPriceSuggestion(categoryId, location);
  res.json({ success: true, data: suggestion });
});

export const createItem = asyncHandler(async (req, res) => {
  const result = await itemService.createItem(req.user, req.body);
  res.status(201).json({ success: true, data: result });
});

export const updateItem = asyncHandler(async (req, res) => {
  const updated = await itemService.updateItem(Number(req.params.id), req.user, req.body);
  res.json({ success: true, data: updated });
});

export const deleteItem = asyncHandler(async (req, res) => {
  const deleted = await itemService.softDeleteItem(Number(req.params.id), req.user);
  res.json({ success: true, data: deleted });
});

export const getAvailability = asyncHandler(async (req, res) => {
  const availability = await getItemAvailability(Number(req.params.id));
  res.json({ success: true, data: availability });
});

export const uploadImages = asyncHandler(async (req, res) => {
  const uploaded = await itemService.addItemImages(Number(req.params.id), req.user, req.files);
  res.status(201).json({ success: true, data: uploaded });
});

export const deleteImage = asyncHandler(async (req, res) => {
  const deleted = await itemService.removeItemImage(
    Number(req.params.id),
    Number(req.params.imageId),
    req.user
  );
  res.json({ success: true, data: deleted });
});

export const setPrimaryImage = asyncHandler(async (req, res) => {
  const updated = await itemService.setPrimaryImage(
    Number(req.params.id),
    Number(req.params.imageId),
    req.user
  );
  res.json({ success: true, data: updated });
});

export const addBlock = asyncHandler(async (req, res) => {
  const block = await itemService.addAvailabilityBlock(Number(req.params.id), req.user, req.body);
  res.status(201).json({ success: true, data: block });
});

export const deleteBlock = asyncHandler(async (req, res) => {
  const deleted = await itemService.removeAvailabilityBlock(
    Number(req.params.id),
    Number(req.params.blockId),
    req.user
  );
  res.json({ success: true, data: deleted });
});

export const getItemReviews = asyncHandler(async (req, res) => {
  const itemId = Number(req.params.id);
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 10));
  const offset = (page - 1) * limit;

  const rows = await db
    .select({
      id: reviews.id,
      rating: reviews.rating,
      comment: reviews.comment,
      createdAt: reviews.createdAt,
      reviewerId: reviews.reviewerId,
      reviewerName: users.name,
      reviewerAvatar: users.avatarUrl,
    })
    .from(reviews)
    .innerJoin(users, eq(reviews.reviewerId, users.id))
    .where(eq(reviews.itemId, itemId))
    .orderBy(desc(reviews.createdAt))
    .limit(limit)
    .offset(offset);

  const [{ value: total }] = await db
    .select({ value: count() })
    .from(reviews)
    .where(eq(reviews.itemId, itemId));

  res.json({
    success: true,
    data: rows,
    meta: { page, limit, total: Number(total), totalPages: Math.ceil(Number(total) / limit) },
  });
});
