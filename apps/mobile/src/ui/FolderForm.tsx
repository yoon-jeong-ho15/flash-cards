import React, { useState } from "react";
import { store, useStore } from "../platform/runtime";
import { Button, Dialog, Field, Sheet, showError } from "./kit";

export function FolderForm({
  id,
  onClose,
  onSaved,
}: {
  id?: string;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const original = useStore().folders.find((f) => f.id === id);
  const [title, setTitle] = useState(original?.title || "");
  const [description, setDescription] = useState(original?.description || "");
  const [busy, setBusy] = useState(false);

  const save = () => {
    setBusy(true);
    void store
      .saveFolder(id, title, description)
      .then(onSaved)
      .catch(showError)
      .finally(() => setBusy(false));
  };

  const fields = (
    <>
      <Field
        label="폴더 제목"
        value={title}
        onChangeText={setTitle}
        autoFocus
        maxLength={200}
      />
      <Field
        label="설명"
        value={description}
        onChangeText={setDescription}
        multiline
      />
    </>
  );

  if (!id) {
    return (
      <Sheet title="새 폴더" onClose={onClose}>
        {fields}
        <Button title="저장" icon="save" busy={busy} onPress={save} />
      </Sheet>
    );
  }

  return (
    <Dialog title="폴더 수정" onClose={onClose}>
      {fields}
      <Button title="저장" icon="save" busy={busy} onPress={save} />
    </Dialog>
  );
}
