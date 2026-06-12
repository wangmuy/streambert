---
name: new-component
description: Generate a new React component with standardized template structure
disable_model_invocation: true
---

# new-component — React 组件模板

当需要创建新的 React 组件时，使用此模板生成标准化结构。

## 模板结构

```jsx
import { X } from "../../utils/storage.js";

export default function ComponentName({ ... }) {
  return (
    <div className="component-name">
      {/* content */}
    </div>
  );
}
```

## 使用方式

调用 `/new-component <组件名>` 或让 AtomCode 在检测到需要新组件时自动创建。

## 规范

- 使用 `export default function` 形式
- 组件名使用 PascalCase
- 样式类名使用 kebab-case，与组件名对应
- Props 使用解构赋值
- 大型组件拆分为子组件
