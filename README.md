# Organigrama Perú

## Exportar a PowerPoint

En **Organigramas**, selecciona una vista completa y pulsa **Exportar PowerPoint (.pptx)**.
Se descarga una diapositiva 16:9 con toda la selección, independientemente del zoom y del desplazamiento.
Si no cabe, reduce el alcance a una gerencia, un área o los reportes directos.
Los mínimos de las cajas son 10 pt para el texto principal y 9 pt para las notas, configurables en
`src/config/chartDesign.ts`. Las vistas incompletas tienen la descarga deshabilitada.

Cada caja y su texto forman un único objeto editable. PptxGenJS 4.0.1 genera líneas y trazados
editables independientes. Al mover una caja en PowerPoint hay que ajustar sus líneas manualmente.
El XML de la diapositiva carece de las referencias de anclaje `a:stCxn` y `a:endCxn`.

Para probar la descarga local, genera `tests/fixtures/FTE_valid.xlsx` con `npm run fixture:xlsx`,
cárgalo y confirma la primera fila de datos como raíz. Las pruebas en `tests/powerPoint.test.ts`
incluyen además una jefatura funcional ficticia sin cambiar la configuración de la aplicación.

## React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend updating the configuration to enable type-aware lint rules:

```js
export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...

      // Remove tseslint.configs.recommended and replace with this
      tseslint.configs.recommendedTypeChecked,
      // Alternatively, use this for stricter rules
      tseslint.configs.strictTypeChecked,
      // Optionally, add this for stylistic rules
      tseslint.configs.stylisticTypeChecked,

      // Other configs...
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])

```

You can also install [eslint-plugin-react-x](https://npmx.dev/package/eslint-plugin-react-x) and [eslint-plugin-react-dom](https://npmx.dev/package/eslint-plugin-react-dom) for React-specific lint rules:

```js
// eslint.config.js
import reactX from 'eslint-plugin-react-x'
import reactDom from 'eslint-plugin-react-dom'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...
      // Enable lint rules for React
      reactX.configs['recommended-typescript'],
      // Enable lint rules for React DOM
      reactDom.configs.recommended,
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])

```
