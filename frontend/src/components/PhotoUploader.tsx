"use client";

import { useEffect, useRef, useState } from "react";
import { api, ApiError, errorMessage } from "@/lib/api";
import { ErrorText, Textarea } from "./ui";

export type MediaInput = { key: string } | { url: string };

type Upload = { name: string; previewUrl: string; key?: string; error?: string };

const ACCEPT = ["image/jpeg", "image/png", "image/webp"];
const MAX_BYTES = 10 * 1024 * 1024;

// Uploads photos straight to the storage bucket with signed URLs from
// POST /uploads, and also accepts pasted links. Reports the media list to
// send via onChange; `busy` is true while any upload is still running.
export function PhotoUploader({
  onChange,
  uploadEndpoint = "/uploads",
}: {
  onChange: (media: MediaInput[], busy: boolean) => void;
  uploadEndpoint?: string;
}) {
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [links, setLinks] = useState("");
  const [disabled, setDisabled] = useState<string | null>(null);

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  useEffect(() => {
    const keys = uploads.flatMap((u) => (u.key ? [{ key: u.key }] : []));
    const urls = links.split(/\s+/).filter(Boolean).map((url) => ({ url }));
    onChangeRef.current([...keys, ...urls], uploads.some((u) => !u.key && !u.error));
  }, [uploads, links]);

  const update = (name: string, change: Partial<Upload>) =>
    setUploads((current) => current.map((u) => (u.name === name ? { ...u, ...change } : u)));

  const upload = async (file: File, name: string) => {
    if (!ACCEPT.includes(file.type)) return update(name, { error: "Only JPEG, PNG or WebP" });
    if (file.size > MAX_BYTES) return update(name, { error: "Larger than 10 MB" });
    try {
      const target = await api<{ key: string; uploadUrl: string }>("POST", uploadEndpoint, { contentType: file.type });
      const response = await fetch(target.uploadUrl, { method: "PUT", headers: { "content-type": file.type }, body: file });
      if (!response.ok) throw new Error(`Upload failed (${response.status})`);
      update(name, { key: target.key });
    } catch (error) {
      if (error instanceof ApiError && error.code === "STORAGE_NOT_CONFIGURED") setDisabled(error.message);
      update(name, { error: errorMessage(error) });
    }
  };

  const add = (files: FileList | null) => {
    const added = Array.from(files ?? []).map((file) => ({ file, name: `${Date.now()}-${Math.random()}-${file.name}` }));
    setUploads((current) => [...current, ...added.map(({ file, name }) => ({ name, previewUrl: URL.createObjectURL(file) }))]);
    added.forEach(({ file, name }) => void upload(file, name));
  };

  const remove = (name: string) => setUploads((current) => current.filter((u) => u.name !== name));

  return (
    <div className="space-y-2">
      {!disabled && (
        <input
          type="file"
          accept={ACCEPT.join(",")}
          multiple
          onChange={(e) => {
            add(e.target.files);
            e.target.value = "";
          }}
          className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-emerald-50 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-emerald-800 hover:file:bg-emerald-100"
        />
      )}
      {uploads.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {uploads.map((u) => (
            <li key={u.name} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={u.previewUrl} alt="" className={`h-20 w-24 rounded border object-cover ${u.error ? "border-red-400 opacity-50" : "border-slate-200"}`} />
              <span className="absolute bottom-0 left-0 right-0 rounded-b bg-black/60 px-1 text-center text-[10px] text-white">
                {u.error ? "Failed" : u.key ? "Uploaded" : "Uploading…"}
              </span>
              <button type="button" onClick={() => remove(u.name)} aria-label="Remove photo" className="absolute -right-1.5 -top-1.5 h-5 w-5 rounded-full bg-slate-700 text-xs leading-5 text-white">
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      <ErrorText>{disabled ?? uploads.find((u) => u.error)?.error ?? null}</ErrorText>
      <Textarea
        rows={2}
        value={links}
        placeholder="Or paste photo links (https://…), one per line"
        onChange={(e) => setLinks(e.target.value)}
      />
    </div>
  );
}
