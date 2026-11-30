import { collections, withTransaction } from '$lib/server/database';
import { PRODUCT_KINDS } from '$lib/types/Product';
import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getS3Client } from '$lib/server/s3';
import { env } from '$env/dynamic/private';
import { z } from 'zod';

export const load: PageServerLoad = async ({ params }) => {
	const [product, pictures, availablePhotos] = await Promise.all([
		collections.products.findOne({ _id: params.id }),
		collections.pictures.find({ productId: params.id }).sort({ createdAt: 1 }).toArray(),
		collections.pictures
			.find({ productId: { $exists: false } })
			.sort({ createdAt: -1 })
			.toArray(),
	]);

	if (!product) {
		throw error(404, 'Produit non trouvé');
	}

	product.photos = pictures;

	return {
		product,
		availablePhotos,
	};
};

export const actions: Actions = {
	update: async ({ request, params }) => {
		const formData = await request.formData();

		const parsed = z
			.object({
				name: z.string().trim().min(1, 'Le nom du produit est obligatoire.').max(255),
				state: z.enum(['draft', 'published']),
				kind: z.enum([PRODUCT_KINDS[0], ...PRODUCT_KINDS.slice(1)]),
				description: z.string().default(''),
				price: z.number({ coerce: true }).int().positive('Le prix doit être un entier positif.'),
				stock: z.number({ coerce: true }).int().min(0, 'Le stock doit être positif ou nul.'),
				shippingPrice: z
					.number({ coerce: true })
					.min(0, 'Les frais de livraison doivent être positifs ou nuls.'),
			})
			.safeParse({
				name: formData.get('name'),
				state: formData.get('state'),
				kind: formData.get('kind'),
				description: formData.get('description') ?? '',
				price: formData.get('price'),
				stock: formData.get('stock'),
				shippingPrice: formData.get('shippingPrice') ?? 0,
			});

		if (!parsed.success) {
			return fail(400, {
				error: parsed.error.issues[0]?.message ?? 'Données du formulaire invalides.',
			});
		}

		const { name, state, kind, description, price, stock, shippingPrice } = parsed.data;

		const product = await collections.products.findOneAndUpdate(
			{ _id: params.id },
			{
				$set: {
					name,
					state,
					kind,
					description: description.replaceAll('\r', ''),
					price,
					stock,
					shippingPrice,
					canGroupShipping: formData.get('canGroupShipping') === 'on',
					updatedAt: new Date(),
				},
			},
			{ returnDocument: 'after' }
		);

		if (!product) {
			throw error(404, 'Produit non trouvé');
		}

		return { saved: true };
	},

	delete: async ({ params }) => {
		await withTransaction(async (session) => {
			const product = await collections.products.findOneAndDelete({ _id: params.id }, { session });

			if (!product) {
				throw error(404, 'Produit non trouvé');
			}

			const pictures = await collections.pictures
				.find({ productId: params.id }, { session })
				.toArray();

			await collections.pictures.deleteMany(
				{ _id: { $in: pictures.map((p) => p._id) } },
				{ session }
			);
			const bucket = env.S3_BUCKET;
			if (!bucket) {
				throw new Error('S3_BUCKET is not set');
			}
			const s3client = getS3Client();

			for (const key of pictures.flatMap((p) => [
				p.storage.original.key,
				...p.storage.formats.map((s) => s.key),
			])) {
				await s3client.deleteObject({ Key: key, Bucket: bucket });
			}
		});

		throw redirect(303, '/admin/produits');
	},
};
