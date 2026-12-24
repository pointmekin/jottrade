import { create } from "zustand";

type CommandPaletteState = {
	isOpen: boolean;
	setIsOpen: (isOpen: boolean) => void;
};

export const useCommandPaletteStore = create<CommandPaletteState>()((set) => ({
	isOpen: false,
	setIsOpen: (isOpen) => set({ isOpen }),
}));
