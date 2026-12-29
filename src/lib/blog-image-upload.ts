function getLocalFileName(source: string): string | null {
  let path: string;

  if (/^file:/i.test(source)) {
    try {
      path = new URL(source).pathname;
    } catch {
      return null;
    }
  } else if (/^[a-z]:[\\/]/i.test(source)) {
    path = source;
  } else {
    return null;
  }

  try {
    const fileName = decodeURIComponent(path).replace(/\\/g, "/").split("/").pop();
    return fileName || null;
  } catch {
    return null;
  }
}

function containsUnsafeCharacter(value: string, maximumCodePoint: number, rejectBackslash = false): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= maximumCodePoint || code === 0x7f || (rejectBackslash && value[index] === "\\")) {
      return true;
    }
  }
  return false;
}

async function fileAsBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  const chunkSize = 0x8000;

  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }

  return btoa(binary);
}

export async function matchPastedBlogImageFiles(
  imageSources: readonly string[],
  files: readonly File[],
): Promise<number[] | null> {
  if (imageSources.length === 0 || imageSources.length !== files.length) return null;

  const assignedFiles = new Set<number>();
  const base64ByFile = new Map<number, Promise<string>>();
  const matches: number[] = [];

  for (const source of imageSources) {
    const dataUriMatch = /^data:image\/[^,]*;base64,([\da-z+/=\s]+)$/i.exec(source);
    let candidates: number[];

    if (dataUriMatch) {
      const sourceBase64 = dataUriMatch[1].replace(/\s/g, "");
      const sourceMimeType = /^data:(image\/[\w.+-]+);/i.exec(source)?.[1]?.toLowerCase();
      const matchingFiles = await Promise.all(
        files.map(async (file, index) => {
          if (assignedFiles.has(index)) return false;
          if (file.type.toLowerCase() !== sourceMimeType) return false;
          let encoded = base64ByFile.get(index);
          if (!encoded) {
            encoded = fileAsBase64(file);
            base64ByFile.set(index, encoded);
          }
          return (await encoded) === sourceBase64;
        }),
      );
      candidates = matchingFiles.flatMap((matchesFile, index) =>
        matchesFile ? [index] : [],
      );
    } else {
      const fileName = getLocalFileName(source);
      if (!fileName) return null;
      candidates = files.flatMap((file, index) =>
        !assignedFiles.has(index) && file.name === fileName ? [index] : [],
      );
    }

    if (candidates.length !== 1) return null;
    assignedFiles.add(candidates[0]);
    matches.push(candidates[0]);
  }

  return matches;
}

export function validatePastedBlogImageUploads(
  paths: readonly unknown[],
  expectedCount: number,
  getPublicUrl: (path: string) => string,
): string[] {
  if (paths.length !== expectedCount) {
    throw new Error("Image upload did not return one path per pasted image.");
  }

  const validPaths = paths.map((path) => {
    if (
      typeof path !== "string" ||
      path.length === 0 ||
      path.trim() !== path ||
      containsUnsafeCharacter(path, 0x1f) ||
      path.startsWith("/") ||
      path.includes("\\") ||
      !/^[a-z\d._/-]+$/i.test(path) ||
      path.split("/").some((segment) => !segment || segment === "." || segment === "..")
    ) {
      throw new Error("Image upload returned an invalid storage path.");
    }
    return path;
  });

  return validPaths.map((path) => {
    const publicUrl = getPublicUrl(path);
    if (
      typeof publicUrl !== "string" ||
      publicUrl.length === 0 ||
      publicUrl.trim() !== publicUrl ||
      /%(?![\da-f]{2})/i.test(publicUrl) ||
      containsUnsafeCharacter(publicUrl, 0x20, true) ||
      !/^https?:\/\//i.test(publicUrl)
    ) {
      throw new Error("Image upload returned an invalid public URL.");
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(publicUrl);
    } catch {
      throw new Error("Image upload returned an invalid public URL.");
    }

    if (
      !["http:", "https:"].includes(parsedUrl.protocol) ||
      !parsedUrl.hostname ||
      parsedUrl.username ||
      parsedUrl.password
    ) {
      throw new Error("Image upload returned an invalid public URL.");
    }

    return publicUrl;
  });
}

export async function uploadAndCommitPastedBlogImages(
  files: readonly File[],
  expectedCount: number,
  uploadImage: (file: File) => Promise<string>,
  getPublicUrl: (path: string) => string,
  commit: (publicUrls: string[]) => void,
): Promise<void> {
  if (files.length !== expectedCount) {
    throw new Error("Image upload did not receive one file per pasted image.");
  }

  const paths = await Promise.all(files.map((file) => uploadImage(file)));
  const publicUrls = validatePastedBlogImageUploads(paths, expectedCount, getPublicUrl);
  commit(publicUrls);
}
