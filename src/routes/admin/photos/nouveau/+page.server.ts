import type { Actions, PageServerLoad } from './$types';
import { collections } from '$lib/server/database';
import { generatePicture } from '$lib/server/photo';
import { fail, isHttpError, redirect } from '@sveltejs/kit';
import { z } from 'zod';

export const load: PageServerLoad = async ({ url }) => {
	const products = await collections.products
		.find({}, { projection: { _id: 1, name: 1, state: 1 } })
		.sort({ name: 1 })
		.toArray();

	const initialProductId = url.searchParams.get('productId')?.trim() ?? '';

	return {
		products,
		initialProductId,
	};
};

export const actions: Actions = {
	default: async ({ request, url }) => {
		const formData = await request.formData();

		const parsed = z
			.object({
				productId: z.string().optional(),
				photoId: z.string().min(1),
			})
			.safeParse({
				productId: formData.get('productId') ?? undefined,
				photoId: formData.get('photoId'),
			});

		if (!parsed.success) {
			return fail(400, { error: "L'envoi de la photo est incomplet. Veuillez réessayer." });
		}

		const resolvedProductId =
			parsed.data.productId?.trim() || url.searchParams.get('productId')?.trim() || undefined;

		if (resolvedProductId) {
			const exists = await collections.products.findOne(
				{ _id: resolvedProductId },
				{ projection: { _id: 1 } }
			);
			if (!exists) {
				return fail(404, { error: 'Le produit sélectionné est introuvable.' });
			}
		}

		try {
			await generatePicture(parsed.data.photoId, {
				productId: resolvedProductId,
			});
		} catch (err) {
			if (isHttpError(err)) {
				return fail(err.status, { error: err.body.message });
			}
			throw err;
		}

		if (resolvedProductId) {
			throw redirect(303, '/admin/produits/' + resolvedProductId);
		}

		throw redirect(303, '/admin/photos/' + parsed.data.photoId);
	},
};
