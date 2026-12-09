# Agent Note: Knowledge selection follows the active Session

Status: implemented

[English](2026-12-07-knowledge-selection-follows-active-session.md) | 中文

## Problem

知识库选择器由输入框命令层打开；当主视图已经切换到一个新建或刚选中的会话时，命令调用上下文可能仍短暂保留上一个会话。只信任该上下文的命令会把绑定写到错误会话。泛化传输错误也会掩盖检索失败的真实原因，例如缺少 embedding 绑定、授权失败或请求格式错误。

## Decision

命令通过 `uiSession.adapter.current` 解析当前渲染的会话，只在无法取得当前绑定时回退到命令调用会话。每个会话拥有独立的选择器控制器、持久选择事件和投影。检索读取该会话的完整选择，并发送一个有界多空间请求。部分检索保留成功证据，记录包含失败空间 ID 和安全上游细节的持久 notice，然后继续模型轮次；全部空间失败才终止轮次。

Host 保留上游 HTTP 状态、稳定错误码、安全 details、request id 和 trace id。`KnowledgeSpaceSummary.embeddingModel` 只从类型为 `embedding` 的映射项派生，并兼容知识库 API 返回的按键对象形式。

## Alternatives considered

**继续使用命令调用会话。** 该上下文通常正确，但可能在主视图切换时滞后，并把选择追加到上一会话。

**把选择放进浏览器存储或进程级全局映射。** 这会失去服务端会话所有权，并破坏重放、分支和多客户端一致性。

**任一空间失败就终止整轮。** 这会丢弃其他独立空间可用的证据；API 和 UI 可以标明被省略的空间，同时让模型基于成功空间回答。

## Consequences

知识库选择跟随对话导航，在页面重载和进程重启后保留，也不会在会话间串扰。部分回答会明确标记降级，而不是假装所有已选空间都参与了检索。Host 必须保证结构化失败细节安全，客户端在打开选择器前必须解析当前 adapter 绑定。
