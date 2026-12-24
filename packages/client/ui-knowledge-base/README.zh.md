---
description: "DeepSeek Harness Web GUI 的单栏知识库选择弹窗、会话面板数量和嵌入式管理页面。"
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-knowledge-base

[English](README.md) | 中文

## 概述

本客户端插件在输入框加号菜单加入“知识库”和“技能”，管理知识库绑定、插入只针对当前消息的 skill 引用，在会话面板中显示知识库数量，并在 Harness 主面板中嵌入独立管理页面。两个选择器都复用 Harness 弹窗、控件、主题 token 和响应式布局。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制](#known-limitations-and-deferred-work)

-----

<a id="use-this-package"></a>
## 使用本包

与 `ui-commands`、`ui-conversation` 和 `ui-session-panel` 一起挂载。输入框或会话面板中的“知识库”行打开单栏选择器；完成凭据配置时，Harness 默认打开嵌入式管理工作台，并在会话面板的环境下方显示当前数量。

### 交互状态

选择器区分 Loading、无权限、无搜索结果、保存失败、数量上限和保存中。文件夹显示父级路径并缩进子项，只有知识库空间带复选框。勾选知识库会加入草稿，取消勾选会从草稿移除。保存失败和数量上限提示显示在选择控件下方。关闭或保存失败会保留草稿；在保存成功前，界面不会假装绑定已完成。

技能选择器与 `/` 的 skill 分组都读取当前 Session 的 Harness skill 目录。点击一行会把原子 `/name` 引用插入草稿并关闭选择器，不会再写入 Session 绑定；该引用会随消息提交，并随草稿一起清空。

侧边栏的“技能”位于“知识库”之后，并嵌入已鉴权的市场与个人技能工作台。嵌入页可以通过类型化、校验 origin 的父页面消息请求“在对话中使用”“与 Harness 创建”或刷新目录。使用动作会打开新 Session，并在草稿中选中该 skill；创建动作会打开新 Session，已经选中 `skill-creator` 并预填技能创建提示。

输入框把“技能”放在访问模式控件之后作为一级按钮，不再放入添加菜单。锚定选择器与输入框同宽，显示全部已开启技能的数量，支持键盘选择，不会以居中模态框覆盖对话。已选技能以可移除标签保留在输入框内部；关闭选择器后，它们仍会随下一条消息提交。

<a id="understand-the-implementation"></a>
## 理解实现

每个会话有一个 `KnowledgeDialogController` 管理草稿与保存流程。已提交状态来自 `knowledgeBaseBinding`，不会把选择保存成全局客户端状态。

管理面板每次挂载或重试都会通过 `knowledgeBase.open()` 获取新的短时一次性浏览器启动 URL，渲染层不会收到账号 Token 或 API Key。iframe load 事件与版本化 ready 消息都成立后才结束加载；Harness 同步当前明暗模式、语义色、字体族、字号和行高。嵌入 iframe 时知识库应用隐藏自身导航，独立页面仍显示完整管理界面。

<a id="further-exploration"></a>
## 进一步探索

- [Host 知识库插件](../../context/knowledge-base/README.zh.md)
- [命令菜单](../../client/ui-commands/README.zh.md)
- [侧边栏](../../client/ui-sidebar/README.zh.md)

<a id="model-experience"></a>
## 模型体验

### 会话知识库绑定

#### 模型看到什么

本包不提交提示词，只修改持久会话中的 `knowledgeBaseBinding`，供 Host 在下一人类步骤前读取。

#### Token 影响

绑定本身不增加模型 token。

#### KV Cache 影响

没有直接影响；Host 追加检索证据后才增加请求 token。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制

- 管理页通过 iframe 嵌入，继续拥有知识库平台的登录和生命周期。父页面 origin 校验保护主题与团队切换消息；业务 ready 消息提供真实的启动确认；浏览器仍可能隐藏 DNS、TLS、混合内容、CSP 和 frame 策略失败，因此面板同时以 12 秒期限做超时兜底。后端依赖失败与账号、传输错误分别展示。

### 开发备注

无。
