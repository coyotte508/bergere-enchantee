import { replacePicture } from '$lib/server/photo';
import { json } from '@sveltejs/kit';
import { z } from 'zod';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ params, request }) => {
	const { photoId } = z.object({ photoId: z.string().min(1) }).parse(await request.json());
	const updated = await replacePicture(params.id, photoId);
	return json(updated);
};
