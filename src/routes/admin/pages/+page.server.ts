import { collections } from '$lib/server/database';
import { pages } from '$lib/server/page';
import { picturesForProducts } from '$lib/server/photo';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
	const [photos, products] = await Promise.all([
		collections.pictures
			.find({ productId: { $exists: false } })
			.sort({ createdAt: -1 })
			.toArray(),
		collections.products.find({}).sort({ updatedAt: -1 }).toArray(),
	]);

	const coverPictures = await picturesForProducts(products.map((p) => p._id));
	const coverByProduct = Object.fromEntries(
		coverPictures.filter((p) => p.productId).map((p) => [p.productId as string, p])
	);

	return {
		pages: Object.values(pages),
		photos,
		products: products.map((product) => ({
			...product,
			coverPhoto: coverByProduct[product._id] ?? null,
		})),
	};
};
