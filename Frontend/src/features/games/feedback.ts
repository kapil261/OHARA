import { PATIENT } from '../../i18n/patient';
import { speak } from '../../lib/voice';
import { useUiStore } from '../../store/uiStore';

let last = -1;

/** Say a short, varied word of praise in the patient's language ("Well done!", "शाबाश!", "বৰ ভাল!"). */
export function praise() {
  const lang = useUiStore.getState().settings.lang;
  const list = PATIENT[lang].praise;
  let i = Math.floor(Math.random() * list.length);
  if (i === last) i = (i + 1) % list.length;
  last = i;
  speak(list[i]!, { lang, en: PATIENT.en.praise[i] });
}

/** A kind "Not quite. Try again." in the patient's language, followed by the hint when there is one. */
export function tryAgain(hint?: string, hintEn?: string) {
  const lang = useUiStore.getState().settings.lang;
  const t = PATIENT[lang].tryAgain;
  speak(hint ? `${t} ${hint}` : t, { lang, en: hintEn ? `${PATIENT.en.tryAgain} ${hintEn}` : PATIENT.en.tryAgain });
}
