import { collections, withTransaction } from '$lib/server/database';
import { getPicturePageUsages } from '$lib/server/page';
import { error, fail, redirect } from '@sveltejs/kit';
import type { PageServerLoad, Actions } from './$types';
import { getS3Client } from '$lib/server/s3';
import { env } from '$env/dynamic/private';

export const load: PageServerLoad = async ({ params }) => {
	const [picture, products] = await Promise.all([
		collections.pictures.findOne({ _id: params.id }),
		collections.products
			.find({}, { projection: { _id: 1, name: 1, state: 1 } })
			.sort({ name: 1 })
			.toArray(),
	]);

	if (!picture) {
		throw error(404, 'Photo non trouvée');
	}

	const linkedProduct = picture.productId
		? (products.find((p) => p._id === picture.productId) ?? null)
		: null;
	const usages = getPicturePageUsages()[params.id] ?? [];

	return {
		photo: picture,
		products,
		linkedProduct,
		usages,
	};
};

export const actions: Actions = {
	update: async function ({ request, params }) {
		const formData = await request.formData();
		const name = String(formData.get('name') ?? '').trim();

		if (!name) {
			return fail(400, { error: 'Le nom de la photo ne peut pas être vide.' });
		}
		if (name.length > 255) {
			return fail(400, { error: 'Le nom ne doit pas dépasser 255 caractères.' });
		}

		const res = await collections.pictures.updateOne(
			{ _id: params.id },
			{
				$set: {
					name,
					updatedAt: new Date(),
				},
			}
		);

		if (!res.matchedCount) {
			throw error(404, 'Photo non trouvée');
		}

		return { saved: 'name' as const };
	},

	linkProduct: async function ({ request, params }) {
		const formData = await request.formData();
		const productId = String(formData.get('productId') ?? '').trim();

		if (productId) {
			const product = await collections.products.findOne(
				{ _id: productId },
				{ projection: { _id: 1 } }
			);
			if (!product) {
				return fail(404, { error: 'Produit introuvable.' });
			}

			const res = await collections.pictures.updateOne(
				{ _id: params.id },
				{
					$set: {
						productId,
						updatedAt: new Date(),
					},
				}
			);
			if (!res.matchedCount) {
				throw error(404, 'Photo non trouvée');
			}
		} else {
			const res = await collections.pictures.updateOne(
				{ _id: params.id },
				{
					$unset: { productId: '' },
					$set: { updatedAt: new Date() },
				}
			);
			if (!res.matchedCount) {
				throw error(404, 'Photo non trouvée');
			}
		}

		return { saved: 'product' as const };
	},

	delete: async function ({ params }) {
		const picture = await collections.pictures.findOne({ _id: params.id });

		if (!picture) {
			throw error(404, 'Photo non trouvée');
		}

		await withTransaction(async (session) => {
			const res = await collections.pictures.deleteOne({ _id: params.id }, { session });

			if (!res.deletedCount) {
				throw new Error('Conflict during picture deletion');
			}

			const bucket = env.S3_BUCKET;
			if (!bucket) {
				throw new Error('S3_BUCKET is not set');
			}
			const s3client = getS3Client();

			for (const key of [
				picture.storage.original.key,
				...picture.storage.formats.map((s) => s.key),
			]) {
				await s3client.deleteObject({ Key: key, Bucket: bucket });
			}
		});

		throw redirect(
			303,
			picture.productId ? '/admin/produits/' + picture.productId : '/admin/photos'
		);
	},
};
