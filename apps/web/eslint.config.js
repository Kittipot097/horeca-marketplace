import reactHooks from "eslint-plugin-react-hooks";
import base from "../../eslint.config.base.js";

export default [...base, reactHooks.configs.flat.recommended];
