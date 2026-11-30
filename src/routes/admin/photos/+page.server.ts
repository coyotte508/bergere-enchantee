import { collections } from '$lib/server/database';
import { getPicturePageUsages } from '$lib/server/page';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
	const [photos, products] = await Promise.all([
		collections.pictures.find({}).sort({ createdAt: -1 }).toArray(),
		collections.products
			.find({}, { projection: { _id: 1, name: 1, state: 1 } })
			.sort({ name: 1 })
			.toArray(),
	]);

	const productsById = Object.fromEntries(products.map((p) => [p._id, p]));

	return {
		photos,
		productsById,
		pageUsages: getPicturePageUsages(),
	};
};
