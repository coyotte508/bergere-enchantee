export const ACCEPTED_IMAGE_MIME_TYPES = [
	'image/jpeg',
	'image/png',
	'image/webp',
	'image/avif',
	'image/gif',
] as const;

export const ACCEPTED_IMAGE_INPUT = ACCEPTED_IMAGE_MIME_TYPES.join(',');
export const MAX_IMAGE_SIZE_BYTES = 20_000_000;

type PhotoUpload = { name: string; file: File; error?: never } | { error: string };

export function validateImageFile(
	file: unknown
): { file: File; error?: never } | { error: string } {
	if (!(file instanceof File) || !file.name) {
		return { error: 'Veuillez sélectionner une image.' };
	}
	if (file.size === 0) {
		return { error: 'Le fichier sélectionné est vide. Veuillez choisir une autre photo.' };
	}
	if (file.size > MAX_IMAGE_SIZE_BYTES) {
		return { error: 'La photo ne doit pas dépasser 20 Mo.' };
	}
	if (
		!ACCEPTED_IMAGE_MIME_TYPES.includes(file.type as (typeof ACCEPTED_IMAGE_MIME_TYPES)[number])
	) {
		return {
			error: 'Format non supporté. Veuillez choisir une image JPEG, PNG, WebP, AVIF ou GIF.',
		};
	}
	return { file };
}

export function suggestPhotoName(filename: string | undefined, fallback = 'Photo'): string {
	const cleaned = filename
		?.replace(/\.[^.]+$/, '')
		.replace(/[_-]+/g, ' ')
		.trim();
	return (cleaned && cleaned.slice(0, 255)) || fallback;
}

/** Read the DOM values at submission time (including browser autofill). */
export function readPhotoUpload(formData: FormData): PhotoUpload {
	const value = formData.get('name');
	const name = typeof value === 'string' ? value.trim() : '';
	if (!name) {
		return { error: 'Veuillez saisir un nom avant d’envoyer la photo.' };
	}
	if (name.length > 255) {
		return { error: 'Le nom ne doit pas dépasser 255 caractères.' };
	}

	const fileResult = validateImageFile(formData.get('photo'));
	if (fileResult.error !== undefined) {
		return fileResult;
	}

	return { name, file: fileResult.file };
}
