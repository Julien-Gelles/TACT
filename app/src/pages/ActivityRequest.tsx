import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import styled from "styled-components";
import { getMyActivityRequests, postMyActivityRequest } from "../api";
import { formControlBase } from "../styles/formTheme";

const Wrap = styled.div`
  max-width: 760px;
`;

const Intro = styled.p`
  margin: 0 0 1rem;
  color: rgba(255, 255, 255, 0.8);
`;

const Form = styled.form`
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
`;

const Label = styled.label`
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  font-size: 0.9rem;
`;

const Input = styled.input`
  ${formControlBase}
  width: 100%;
`;

const InputCounterWrap = styled.div`
  position: relative;
`;

const TextArea = styled.textarea`
  ${formControlBase}
  width: 100%;
  min-height: 110px;
  resize: vertical;
`;

const TextAreaCounterWrap = styled.div`
  position: relative;
`;

const ImagePicker = styled.label`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 140px;
  height: 92px;
  border: 1px dashed #777;
  border-radius: 8px;
  overflow: hidden;
  cursor: pointer;
  background: #232323;
  color: rgba(255, 255, 255, 0.75);
`;

const ImageThumb = styled.img`
  width: 100%;
  height: 100%;
  object-fit: cover;
`;

const HiddenInput = styled.input`
  display: none;
`;

const ImageHint = styled.span`
  font-size: 0.8rem;
  color: rgba(255, 255, 255, 0.62);
`;

const CharsLeft = styled.span`
  position: absolute;
  right: 0.55rem;
  top: 50%;
  transform: translateY(-50%);
  font-size: 0.72rem;
  color: rgba(255, 255, 255, 0.6);
  pointer-events: none;
`;

const TextareaCharsLeft = styled(CharsLeft)`
  top: auto;
  bottom: 0.45rem;
  transform: none;
`;

const Actions = styled.div`
  display: flex;
  align-items: center;
  gap: 0.6rem;
`;

const SaveBtn = styled.button`
  border: 1px solid #535bf2;
  color: #d7dbff;
  background: rgba(83, 91, 242, 0.2);
  &:hover:not(:disabled) {
    background: rgba(83, 91, 242, 0.35);
    border-color: #6c74ff;
    color: #fff;
  }
  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`;

const CancelBtn = styled.button`
  border: 1px solid #666;
  color: rgba(255, 255, 255, 0.9);
  background: transparent;
`;

const MAX_ACTIVITY_IMAGE_BYTES = 2 * 1024 * 1024;
const ALLOWED_ACTIVITY_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp"]);
const MAX_ACTIVITY_REQUESTS = 5;
const TITLE_MAX = 50;
const DESCRIPTION_MAX = 300;
const LINK_MAX = 100;

export const ActivityRequest = () => {
  const navigate = useNavigate();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [link, setLink] = useState("");
  const [image, setImage] = useState("");
  const [requestCount, setRequestCount] = useState(0);
  const [saving, setSaving] = useState(false);

  const canSubmit =
    title.trim().length > 0 &&
    description.trim().length > 0 &&
    !saving &&
    requestCount < MAX_ACTIVITY_REQUESTS;

  useEffect(() => {
    let cancelled = false;
    void getMyActivityRequests()
      .then((r) => {
        if (!cancelled) setRequestCount(r.requests.length);
      })
      .catch(() => {
        if (!cancelled) setRequestCount(0);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setSaving(true);
    try {
      await postMyActivityRequest({
        title: title.trim(),
        description: description.trim(),
        link: link.trim(),
        image,
      });
      toast.success("Demande envoyée. Elle est en attente de vérification.");
      window.dispatchEvent(new Event("activity-requests:updated"));
      navigate("/", { replace: true });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erreur");
    } finally {
      setSaving(false);
    }
  };

  const onSelectImage = (file: File | null, fileInput: HTMLInputElement | null) => {
    if (!file) return;
    if (!ALLOWED_ACTIVITY_IMAGE_TYPES.has(file.type)) {
      toast.error("Format d’image non pris en charge. Utilisez JPEG, PNG, GIF ou WebP.");
      if (fileInput) fileInput.value = "";
      return;
    }
    if (file.size > MAX_ACTIVITY_IMAGE_BYTES) {
      toast.error("Image trop volumineuse (maximum 2 Mo).");
      if (fileInput) fileInput.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const data = typeof reader.result === "string" ? reader.result : "";
      setImage(data);
    };
    reader.onerror = () => {
      toast.error("Impossible de lire ce fichier image.");
      if (fileInput) fileInput.value = "";
    };
    reader.readAsDataURL(file);
  };

  return (
    <Wrap>
      <h1>Demande d'ajout d'activité</h1>
      <Intro>
        Propose une activité. Elle restera visible uniquement pour toi tant qu&apos;elle n&apos;est pas validée par un admin.
      </Intro>
      {requestCount > 1 && (
        <Intro>
          Demandes en attente : <strong>{requestCount}/5</strong>.
        </Intro>
      )}
      <Form onSubmit={onSubmit}>
        <Label>
          Titre
          <InputCounterWrap>
            <Input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.currentTarget.value)}
              maxLength={TITLE_MAX}
              required
              placeholder="Titre de l'activité"
            />
            {TITLE_MAX - title.length <= Math.ceil(TITLE_MAX * 0.2) && <CharsLeft>{TITLE_MAX - title.length}</CharsLeft>}
          </InputCounterWrap>
        </Label>
        <Label>
          Description
          <TextAreaCounterWrap>
            <TextArea
              value={description}
              onChange={(e) => setDescription(e.currentTarget.value)}
              maxLength={DESCRIPTION_MAX}
              required
              placeholder="Décris l'activité"
            />
            {DESCRIPTION_MAX - description.length <= Math.ceil(DESCRIPTION_MAX * 0.2) && (
              <TextareaCharsLeft>{DESCRIPTION_MAX - description.length}</TextareaCharsLeft>
            )}
          </TextAreaCounterWrap>
        </Label>
        <Label>
          Image (optionnelle)
          <ImagePicker htmlFor="activity-request-image" title="Formats: JPEG, PNG, GIF, WebP. Taille max: 2 Mo.">
            {image ? <ImageThumb src={image} alt="Aperçu de l'activité demandée" /> : <span>Choisir</span>}
          </ImagePicker>
          <ImageHint>Formats: JPEG/PNG/GIF/WebP - Taille max: 2 Mo</ImageHint>
          <HiddenInput
            id="activity-request-image"
            type="file"
            accept="image/jpeg,image/png,image/gif,image/webp"
            disabled={saving}
            onChange={(e) => onSelectImage(e.currentTarget.files?.[0] ?? null, e.currentTarget)}
          />
        </Label>
        <Label>
          Lien (optionnel)
          <InputCounterWrap>
            <Input
              type="text"
              value={link}
              onChange={(e) => setLink(e.currentTarget.value)}
              maxLength={LINK_MAX}
              placeholder="https://..."
            />
            {LINK_MAX - link.length <= Math.ceil(LINK_MAX * 0.2) && <CharsLeft>{LINK_MAX - link.length}</CharsLeft>}
          </InputCounterWrap>
        </Label>
        <Actions>
          <CancelBtn type="button" onClick={() => navigate("/")}>
            Retour
          </CancelBtn>
          <SaveBtn type="submit" disabled={!canSubmit}>
            {saving ? "Envoi..." : requestCount >= MAX_ACTIVITY_REQUESTS ? "Limite atteinte (5/5)" : "Envoyer la demande"}
          </SaveBtn>
        </Actions>
      </Form>
    </Wrap>
  );
};
