export function displayableChatText(value:unknown) {
  if (typeof value!=="string") return "";
  const text=value.trim();
  if (/^(?:```|[\[{])/.test(text) ||
      /^\s*(?:image(?:-generation)? prompt|photo direction|photorealistic|vertical 9:16)\b/i.test(text) ||
      /^(?:Erika|Bella|Mia|She)\s+(?:is|wears|stands|poses|sits)\b/i.test(text) &&
      /\b(?:lighting|camera|framing|portrait|photograph|headboard|mirror selfie)\b/i.test(text)) return "";
  return text;
}
