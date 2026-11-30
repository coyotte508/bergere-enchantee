import { collections } from '$lib/server/database';
import { deletePicture, generatePicture } from '$lib/server/photo';
import { error, json } from '@sveltejs/kit';
import { z } from 'zod';
import type { RequestHandler } from './$types';

async function ensureProduct(productId: string) {
	const product = await collections.products.findOne(
		{ _id: productId },
		{ projection: { _id: 1 } }
	);
	if (!product) {
		throw error(404, 'Produit non trouvé');
	}
}

export const POST: RequestHandler = async ({ params, request }) => {
	await ensureProduct(params.id);

	const { photoId } = z.object({ photoId: z.string().min(1) }).parse(await request.json());

	const picture = await generatePicture(photoId, {
		productId: params.id,
	});

	return json(picture);
};

const patchSchema = z.discriminatedUnion('action', [
	z.object({ action: z.literal('attach'), pictureId: z.string().min(1) }),
	z.object({ action: z.literal('detach'), pictureId: z.string().min(1) }),
	z.object({ action: z.literal('setCover'), pictureId: z.string().min(1) }),
]);

export const PATCH: RequestHandler = async ({ params, request }) => {
	await ensureProduct(params.id);

	const body = patchSchema.parse(await request.json());

	if (body.action === 'attach') {
		const updated = await collections.pictures.findOneAndUpdate(
			{ _id: body.pictureId },
			{ $set: { productId: params.id, updatedAt: new Date() } },
			{ returnDocument: 'after' }
		);
		if (!updated) {
			throw error(404, 'Photo non trouvée');
		}
		return json(updated);
	}

	if (body.action === 'detach') {
		const updated = await collections.pictures.findOneAndUpdate(
			{ _id: body.pictureId, productId: params.id },
			{ $unset: { productId: '' }, $set: { updatedAt: new Date() } },
			{ returnDocument: 'after' }
		);
		if (!updated) {
			throw error(404, 'Photo non trouvée sur ce produit');
		}
		return json(updated);
	}

	// setCover: place this picture before the oldest picture of the product so sort({ createdAt: 1 }) puts it first.
	const oldest = await collections.pictures
		.find({ productId: params.id })
		.sort({ createdAt: 1 })
		.limit(1)
		.toArray();

	const first = oldest[0];
	if (!first || first._id === body.pictureId) {
		const current = await collections.pictures.findOne({
			_id: body.pictureId,
			productId: params.id,
		});
		if (!current) {
			throw error(404, 'Photo non trouvée sur ce produit');
		}
		return json(current);
	}

	const newCreatedAt = new Date(new Date(first.createdAt).getTime() - 1000);
	const updated = await collections.pictures.findOneAndUpdate(
		{ _id: body.pictureId, productId: params.id },
		{ $set: { createdAt: newCreatedAt, updatedAt: new Date() } },
		{ returnDocument: 'after' }
	);
	if (!updated) {
		throw error(404, 'Photo non trouvée sur ce produit');
	}
	return json(updated);
};

export const DELETE: RequestHandler = async ({ params, request }) => {
	await ensureProduct(params.id);

	const { pictureId } = z.object({ pictureId: z.string().min(1) }).parse(await request.json());

	const picture = await collections.pictures.findOne({
		_id: pictureId,
		productId: params.id,
	});
	if (!picture) {
		throw error(404, 'Photo non trouvée sur ce produit');
	}

	await deletePicture(pictureId);
	return json({ deleted: pictureId });
};
