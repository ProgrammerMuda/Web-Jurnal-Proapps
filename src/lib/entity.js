import { createContext, useContext } from 'react';

export const EntityContext = createContext('commercial');
export const useNonprofit = () => useContext(EntityContext) === 'nonprofit';
