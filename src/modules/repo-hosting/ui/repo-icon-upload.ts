export const MAX_REPO_ICON_BYTES = 20 * 1024;

/** Validate before embedding in preferences; SVG is rendered only as an image. */
export async function readRepoIcon(file: File): Promise<string> {
  if (file.size === 0 || file.size > MAX_REPO_ICON_BYTES) throw new Error("size");
  const name = file.name.toLowerCase();
  const isPng = name.endsWith(".png") && (!file.type || file.type === "image/png");
  const isSvg = name.endsWith(".svg") && (!file.type || file.type === "image/svg+xml");
  if (!isPng && !isSvg) throw new Error("type");
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("read"));
    reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("read"));
    reader.readAsDataURL(file);
  });
  const encoded = data.slice(data.indexOf(",") + 1);
  const bytes = atob(encoded);
  if (isPng) {
    if (!bytes.startsWith("\x89PNG\r\n\x1a\n")) throw new Error("type");
  } else {
    const xml = new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(bytes, (c) => c.charCodeAt(0)));
    if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error("svg");
    const doc = new DOMParser().parseFromString(xml, "image/svg+xml");
    if (doc.documentElement.localName !== "svg" || doc.querySelector("parsererror, script, foreignObject, style, iframe, image")) throw new Error("svg");
    for (const element of Array.from(doc.querySelectorAll("*"))) {
      for (const attr of Array.from(element.attributes)) {
        if (/^on/i.test(attr.name) || (/(?:href|src)$/i.test(attr.name) && !/^#[\w.-]+$/.test(attr.value)) || /url\s*\(\s*["']?(?!#[\w.-]+["']?\s*\))/i.test(attr.value) || /@import/i.test(attr.value)) throw new Error("svg");
      }
    }
  }
  return `data:image/${isPng ? "png" : "svg+xml"};base64,${encoded}`;
}
