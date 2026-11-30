import type { LayoutServerLoad } from './$types';
import { error, redirect } from '@sveltejs/kit';
import { collections } from '$lib/server/database';

export const load: LayoutServerLoad = async (event) => {
	if (!event.locals.user) {
		throw redirect(303, `/connexion?suivant=${encodeURIComponent(event.url.href)}`);
	}

	if (event.locals.user.authority !== 'admin') {
		throw error(403);
	}

	const [pendingOrdersCount, productsCount, photosCount] = await Promise.all([
		collections.orders.countDocuments({ status: 'pending' }),
		collections.products.countDocuments({}),
		collections.pictures.countDocuments({}),
	]);

	return {
		adminCounts: {
			pendingOrders: pendingOrdersCount,
			products: productsCount,
			photos: photosCount,
		},
	};
};
