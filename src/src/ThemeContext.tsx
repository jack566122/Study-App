import { createContext,useContext,type ReactNode } from 'react';
import { themes,type ThemeId } from './theme';
const ThemeContext=createContext(themes.minimal);
export function ThemeProvider({theme,children}:{theme:ThemeId;children:ReactNode}){return <ThemeContext.Provider value={themes[theme]}>{children}</ThemeContext.Provider>;}
export const useTheme=()=>useContext(ThemeContext);
