-- Nuevo rubro para CRM / empresa (p. ej. comercio minorista)
ALTER TYPE "IndustryCode" ADD VALUE IF NOT EXISTS 'retail';
