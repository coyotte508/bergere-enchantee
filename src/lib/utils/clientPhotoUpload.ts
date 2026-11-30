import { validateImageFile } from './photoUpload';

async function readErrorMessage(response: Response, fallback: string): Promise<string> {
	try {
		const text = await response.text();
		if (!text) return fallback;
		try {
			const parsed = JSON.parse(text) as { message?: string };
			if (parsed && typeof parsed.message === 'string' && parsed.message.trim()) {
				return parsed.message.trim();
			}
		} catch {
			// plain text response
		}
		return text.length <= 240 ? text : fallback;
	} catch {
		return fallback;
	}
}

/**
 * Presign and upload a validated image file to S3 temporary storage.
 * Returns the pending upload `_id`.
 */
export async function uploadPendingImage(file: File, name: string): Promise<string> {
	const trimmedName = name.trim();
	if (!trimmedName) {
		throw new Error('Veuillez saisir un nom avant d’envoyer la photo.');
	}
	if (trimmedName.length > 255) {
		throw new Error('Le nom ne doit pas dépasser 255 caractères.');
	}

	const check = validateImageFile(file);
	if (check.error !== undefined) {
		throw new Error(check.error);
	}

	const presign = await fetch('/admin/fichiers', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({
			name: trimmedName,
			mimeType: file.type,
			size: file.size,
		}),
	});

	if (!presign.ok) {
		throw new Error(
			await readErrorMessage(
				presign,
				'Impossible de préparer l’envoi de la photo. Veuillez réessayer.'
			)
		);
	}

	const { _id, url } = (await presign.json()) as { _id: string; url: string };

	const put = await fetch(url, {
		method: 'PUT',
		body: file,
	});

	if (!put.ok) {
		throw new Error(
			await readErrorMessage(put, 'L’envoi de la photo a échoué. Veuillez réessayer.')
		);
	}

	return _id;
}

export async function readApiError(response: Response, fallback: string): Promise<string> {
	return readErrorMessage(response, fallback);
}
