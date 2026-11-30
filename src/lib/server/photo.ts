import sharp, { type Metadata } from 'sharp';
import { collections, withTransaction } from '$lib/server/database';
import type { ClientSession } from 'mongodb';
import { error, isHttpError } from '@sveltejs/kit';
import { getS3Client } from './s3';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { env } from '$env/dynamic/private';
import * as mimeTypes from 'mime-types';
import type { ImageData, Picture } from '$lib/types/Picture';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const INVALID_IMAGE_MESSAGE =
	"L'image n'a pas pu être traitée (fichier endommagé ou format non supporté). Essayez de la réexporter.";

async function processPendingUpload(photoId: string, pathPrefix: string) {
	const pendingUpload = await collections.pendingUploads.findOne({ _id: photoId });

	if (!pendingUpload) {
		throw error(404, 'Fichier non trouvé');
	}

	const s3client = getS3Client();
	const bucket = env.S3_BUCKET;
	if (!bucket) {
		throw new Error('S3_BUCKET is not set');
	}

	const url = await getSignedUrl(
		s3client,
		new GetObjectCommand({
			Bucket: pendingUpload.storage.bucket,
			Key: pendingUpload.storage.key,
		})
	);

	const res = await fetch(url);

	if (!res.ok) {
		throw error(500, 'Erreur lors de la récupération du fichier');
	}

	const buffer = Buffer.from(await res.arrayBuffer());

	const image = sharp(buffer, { autoOrient: true });
	let meta: Metadata;
	try {
		meta = await image.metadata();
	} catch (err) {
		console.error('sharp metadata failed', err);
		throw error(400, INVALID_IMAGE_MESSAGE);
	}

	const width = meta.autoOrient?.width ?? meta.width;
	const height = meta.autoOrient?.height ?? meta.height;
	const format = meta.format;

	if (!width || !height) {
		throw error(400, INVALID_IMAGE_MESSAGE);
	}

	if (!format) {
		throw error(400, INVALID_IMAGE_MESSAGE);
	}

	const mime = mimeTypes.lookup(format);

	if (!mime) {
		throw error(400, 'Format d’image non supporté : ' + format);
	}

	const extension = '.' + mimeTypes.extension(mime);

	const uploadedKeys: string[] = [];

	const cleanupUploaded = async () => {
		await Promise.all(
			uploadedKeys.map((key) =>
				s3client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key })).catch(console.error)
			)
		);
	};

	const cleanupPending = async () => {
		await s3client
			.send(
				new DeleteObjectCommand({
					Bucket: pendingUpload.storage.bucket,
					Key: pendingUpload.storage.key,
				})
			)
			.catch(console.error);
		await collections.pendingUploads.deleteOne({ _id: photoId }).catch(console.error);
	};

	try {
		const formats: ImageData[] = [];

		if (width <= 2048 && height <= 2048) {
			let converted: Buffer;
			try {
				converted = await image.clone().toFormat('webp').toBuffer();
			} catch (err) {
				console.error('sharp webp conversion failed', err);
				throw error(400, INVALID_IMAGE_MESSAGE);
			}

			const key = `${pathPrefix}${photoId}-${width}x${height}.webp`;
			await s3client.send(
				new PutObjectCommand({
					Bucket: bucket,
					Key: key,
					Body: converted,
					ContentType: 'image/webp',
				})
			);

			uploadedKeys.push(key);

			formats.push({
				width,
				height,
				key,
				size: converted.length,
			});
		}

		for (const size of [2048, 1024, 512, 256, 128]) {
			if (width > size || height > size) {
				let converted: Buffer;
				let newWidth: number | undefined;
				let newHeight: number | undefined;
				try {
					const out = await image
						.clone()
						.resize(width > height ? { width: size } : { height: size })
						.toFormat('webp')
						.toBuffer({ resolveWithObject: true });
					converted = out.data;
					newWidth = out.info.width;
					newHeight = out.info.height;
				} catch (err) {
					console.error('sharp resize failed', err);
					throw error(400, INVALID_IMAGE_MESSAGE);
				}

				if (!newWidth || !newHeight) {
					throw error(500, 'Could not get resized width and height');
				}

				const key = `${pathPrefix}${photoId}-${newWidth}x${newHeight}.webp`;
				await s3client.send(
					new PutObjectCommand({
						Bucket: bucket,
						Key: key,
						Body: converted,
						ContentType: 'image/webp',
					})
				);

				uploadedKeys.push(key);

				formats.push({
					width: newWidth,
					height: newHeight,
					key,
					size: converted.length,
				});
			}
		}

		const path = `${pathPrefix}${photoId}${extension}`;
		await s3client.send(
			new PutObjectCommand({
				Bucket: bucket,
				Key: path,
				Body: buffer,
				ContentType: mime,
			})
		);
		uploadedKeys.push(path);

		const original: ImageData = {
			key: path,
			width,
			height,
			size: buffer.length,
		};

		return {
			pendingUpload,
			original,
			formats,
			cleanupUploaded,
			cleanupPending,
		};
	} catch (err) {
		await cleanupUploaded();
		if (isHttpError(err)) {
			throw err;
		}
		throw err;
	}
}

/**
 * Upload picture to S3 under different formats, and create a document in db.pictures.
 *
 * You can associate the picture to a product, and you can pass a callback called at the end that if it fails,
 * will cancel everything (remove from DB and S3)
 */
export async function generatePicture(
	photoId: string,
	opts?: { productId?: string; cb?: (session: ClientSession) => Promise<void> }
): Promise<Picture> {
	const pathPrefix = picturePrefix(opts?.productId);
	const { pendingUpload, original, formats, cleanupUploaded, cleanupPending } =
		await processPendingUpload(photoId, pathPrefix);

	const now = new Date();
	const pictureDoc: Picture = {
		_id: photoId,
		name: pendingUpload.name,
		storage: {
			original,
			formats,
		},
		...(opts?.productId && { productId: opts.productId }),
		createdAt: now,
		updatedAt: now,
	};

	try {
		await withTransaction(async (session) => {
			await collections.pictures.insertOne(pictureDoc, { session });

			if (opts?.cb) {
				await opts.cb(session);
			}
		});
	} catch (err) {
		await cleanupUploaded();
		throw err;
	}

	await cleanupPending();
	return pictureDoc;
}

/**
 * Replace the underlying image files of an existing Picture in-place, preserving its _id,
 * productId, createdAt (order), and any page references.
 */
export async function replacePicture(
	pictureId: Picture['_id'],
	newPendingPhotoId: string
): Promise<Picture> {
	const existing = await collections.pictures.findOne({ _id: pictureId });

	if (!existing) {
		throw error(404, 'Photo non trouvée');
	}

	const pathPrefix = picturePrefix(existing.productId);
	const { original, formats, cleanupUploaded, cleanupPending } = await processPendingUpload(
		newPendingPhotoId,
		pathPrefix
	);

	let updated: Picture | null;
	try {
		updated = await collections.pictures.findOneAndUpdate(
			{ _id: pictureId },
			{
				$set: {
					storage: {
						original,
						formats,
					},
					updatedAt: new Date(),
				},
			},
			{ returnDocument: 'after' }
		);
	} catch (err) {
		await cleanupUploaded();
		throw err;
	}

	if (!updated) {
		await cleanupUploaded();
		throw error(404, 'Photo non trouvée');
	}

	await cleanupPending();

	// Delete old S3 files (best-effort)
	const s3client = getS3Client();
	const bucket = env.S3_BUCKET;
	if (bucket) {
		const oldKeys = [existing.storage.original.key, ...existing.storage.formats.map((f) => f.key)];
		await Promise.all(
			oldKeys.map((key) =>
				s3client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key })).catch(console.error)
			)
		);
	}

	return updated;
}

export async function deletePicture(pictureId: Picture['_id']) {
	const res = await collections.pictures.findOneAndDelete({ _id: pictureId });

	if (!res) {
		return;
	}

	const s3client = getS3Client();
	const bucket = env.S3_BUCKET;
	if (!bucket) {
		throw new Error('S3_BUCKET is not set');
	}

	for (const format of res.storage.formats) {
		await s3client
			.send(new DeleteObjectCommand({ Bucket: bucket, Key: format.key }))
			.catch(console.error);
	}

	await s3client
		.send(new DeleteObjectCommand({ Bucket: bucket, Key: res.storage.original.key }))
		.catch(console.error);
}

export function picturePrefix(productId?: string) {
	return productId ? `produits/${productId}/` : `photos/`;
}

export function picturesForProducts(productIds: string[]): Promise<Picture[]> {
	return collections.pictures
		.aggregate<Picture>([
			{ $match: { productId: { $in: productIds } } },
			{ $sort: { createdAt: 1 } },
			{
				$group: {
					_id: '$productId',
					value: { $first: '$$ROOT' },
				},
			},
			{ $replaceRoot: { newRoot: '$value' } },
		])
		.toArray();
}
