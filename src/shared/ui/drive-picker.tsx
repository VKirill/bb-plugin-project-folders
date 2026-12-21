import { t } from "../../../i18n";

export function DrivePicker({
  roots = [],
  path,
  disabled,
  navigate,
}: {
  roots?: string[];
  path: string;
  disabled: boolean;
  navigate: (path: string) => void;
}) {
  const drives = roots.filter((root) => /^[a-z]:[\\/]$/i.test(root));
  if (!drives.length) return null;
  const letter = path.slice(0, 2).toUpperCase();
  const current = drives.find(
    (root) => root.slice(0, 2).toUpperCase() === letter,
  );
  return (
    <select
      className="pf-select"
      dir="ltr"
      aria-label={t("Диск")}
      disabled={disabled}
      value={current ?? ""}
      onChange={(e) => navigate(e.target.value)}
    >
      {!current && (
        <option value="" disabled>
          {t("Диск")}
        </option>
      )}
      {drives.map((root) => (
        <option key={root} value={root}>
          {root.slice(0, 2)}
        </option>
      ))}
    </select>
  );
}
