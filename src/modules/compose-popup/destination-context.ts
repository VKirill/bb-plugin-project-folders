import { createContext, useContext } from "react";

export type PopupDestinationPlace = {
  folderId: string | null;
  hostId?: string;
};

export type PopupDestination = PopupDestinationPlace & {
  projectId: string;
};

export type PopupDestinationReporter = (
  destination: PopupDestination,
  options?: { explicit?: boolean },
) => void;

const PopupDestinationContext = createContext<PopupDestinationReporter | null>(
  null,
);

export const PopupDestinationProvider = PopupDestinationContext.Provider;

export function usePopupDestinationReporter() {
  return useContext(PopupDestinationContext);
}
