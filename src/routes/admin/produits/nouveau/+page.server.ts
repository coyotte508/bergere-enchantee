import { collections } from '$lib/server/database';
import { generatePicture } from '$lib/server/photo';
import { PRODUCT_KINDS } from '$lib/types/Product';
import { generateId } from '$lib/utils/generateId';
import { z } from 'zod';
import type { Actions } from './$types';
import { fail, isHttpError, redirect } from '@sveltejs/kit';

export const actions: Actions = {
	default: async ({ request }) => {
		const formData = await request.formData();

		const parsed = z
			.object({
				description: z.string().trim().default(''),
				kind: z.enum([PRODUCT_KINDS[0], ...PRODUCT_KINDS.slice(1)]),
				name: z.string().trim().min(1, 'Le nom du produit est obligatoire.').max(255),
				price: z.number({ coerce: true }).int().positive('Le prix doit être un entier positif.'),
				photoId: z.string().min(1, "L'envoi de la photo a échoué."),
				shippingPrice: z
					.number({ coerce: true })
					.min(0, 'Les frais de livraison doivent être positifs ou nuls.'),
				canGroupShipping: z.boolean({ coerce: true }).default(false),
			})
			.safeParse(Object.fromEntries(formData));

		if (!parsed.success) {
			const message = parsed.error.issues[0]?.message ?? 'Données du formulaire invalides.';
			return fail(400, { error: message });
		}

		const { name, description, kind, price, photoId, shippingPrice, canGroupShipping } =
			parsed.data;

		const productId = generateId(name);

		try {
			await generatePicture(photoId, {
				productId,
				cb: async (session) => {
					await collections.products.insertOne(
						{
							_id: productId,
							createdAt: new Date(),
							updatedAt: new Date(),
							description: description.replaceAll('\r', ''),
							kind,
							name,
							price,
							photos: [],
							stock: 1,
							state: 'draft',
							shippingPrice,
							canGroupShipping,
						},
						{ session }
					);
				},
			});
		} catch (err) {
			if (isHttpError(err)) {
				return fail(err.status, { error: err.body.message });
			}
			throw err;
		}

		throw redirect(303, '/admin/produits/' + productId);
	},
};
