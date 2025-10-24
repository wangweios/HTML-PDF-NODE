# HTML批量转PDF脚本

这是一个Node.js脚本，用于将HTML内容转换为PDF文件，并按学校分类打包成ZIP文件。脚本支持从数据库获取HTML内容，添加水印，并按照特定逻辑进行分类整理。

## 功能特点

- 从数据库获取HTML内容和学校信息
- 按学校ID分组处理数据
- 可配置的水印功能，支持开关控制（默认关闭）
- 水印文字可自定义，支持3行3列布局
- 生成PDF文件，文件名格式根据政策级别确定：
  - 校级：`学校名称-校级-2026-标题.pdf`
  - 院级：`学院名称-院级-2026-标题.pdf`
- **智能压缩包分组**：按学校ID分组，可配置每N个学校为一个压缩包（默认10个）
- **空内容处理**：当HTML内容为空时，自动生成默认文档结构
- **表格样式优化**：自动为HTML表格添加边框样式，提升PDF可读性
- 为每个学校创建单独的ZIP包，保持文件夹结构
- 记录处理失败的记录ID，便于后续排查

## 环境要求

- Node.js 14.0.0 或更高版本
- Chrome 浏览器（用于HTML到PDF的转换）
- 数据库（MySQL 5.7 或更高版本）
- 安装Chrome浏览器

## 安装依赖

```bash
npm install
```

## 配置说明

在项目根目录创建 `.env` 文件，配置以下参数：

```
# 数据库配置
DB_HOST=数据库主机地址
DB_USER=数据库用户名
DB_PASSWORD=数据库密码
DB_NAME=数据库名称
DB_PORT=3306

# 表名和字段名
DB_TABLE=material_policy_document
HTML_FIELD=html_content
TITLE_FIELD=title
# 水印配置
WATERMARK_ENABLED=false  # 是否启用水印功能 (true/false)
WATERMARK_TEXT=水印    # 水印文字内容

# 压缩包配置
SCHOOLS_PER_ZIP=10       # 每几个学校为一个压缩包，默认为10

# 输出目录
OUTPUT_DIR=./output

# 模拟模式 (设置为true时，即使数据库连接失败也会使用示例数据)
USE_MOCK_DATA=false

# Chrome浏览器路径 (可选，如果自动检测失败，请指定Chrome可执行文件路径)
CHROME_PATH=C:\\Path\\To\\Chrome\\chrome.exe
```

## 使用方法

```bash
node index.js
```

## 执行流程

脚本执行过程如下：

1. **初始化阶段**
   - 加载环境变量配置
   - 创建并清空输出目录（pdfs和zips文件夹）

2. **数据库连接**
   - 尝试连接到数据库
   - 如果连接失败且USE_MOCK_DATA=false，则终止执行
   - 如果连接失败且USE_MOCK_DATA=true，则使用模拟数据继续

3. **获取学校信息**
   - 从material_policy_school表中获取所有学校ID
   - 获取每个学校ID对应的学校名称

4. **按学校处理数据**
   - 对每个学校ID，执行以下操作：
     - 从数据库获取该学校的所有记录
     - 创建以学校名称命名的文件夹
     - 在学校文件夹下创建校级和院级子文件夹

5. **HTML转PDF处理**
   - 对每条记录执行以下操作：
     - 根据政策级别生成PDF文件名：
       - 校级：`学校名称-校级-2026-标题.pdf`
       - 院级：`学院名称-院级-2026-标题.pdf`
     - 确定政策级别（校级/院级）
     - 如果启用水印功能，则添加水印到HTML内容
     - 使用Puppeteer将HTML转换为PDF
     - 将PDF保存到对应的文件夹中

6. **智能压缩包创建**
   - **分组配置**：根据SCHOOLS_PER_ZIP设置确定每包学校数量
   - **批次处理**：按配置数量将学校分组到不同压缩包
   - **保持结构**：压缩包内保持完整的文件夹层级结构
   - **命名规则**：压缩包按批次编号（batch_1.zip, batch_2.zip等）

7. **错误处理和日志**
   - 记录处理成功和失败的统计信息
   - 将失败的记录ID保存到failed_records.txt文件中
   - 显示处理结果摘要

8. **清理资源**
   - 关闭数据库连接
   - 完成处理

## 输出结构

脚本将在 `OUTPUT_DIR` 指定的目录下创建以下结构：

```
output/
├── pdfs/                    # PDF文件目录
│   └── ...
├── zips/                   # 压缩包目录
│   └── ...
└── failed_records.txt      # 记录处理失败的记录ID
```

## 错误处理

- 如果数据库连接失败，脚本会检查 `USE_MOCK_DATA` 设置，决定是否使用模拟数据继续
- 处理失败的记录ID会被记录到 `failed_records.txt` 文件中
- 每个学校处理完成后会显示成功和失败的统计信息

## 常见问题

1. **PDF转换失败**
   - 确保已安装Chrome浏览器
   - 检查 `CHROME_PATH` 环境变量是否正确设置
   - 可以尝试运行: `npx puppeteer browsers install chrome`

2. **数据库连接失败**
   - 检查数据库配置是否正确
   - 确保数据库服务器可以访问
   - 设置 `USE_MOCK_DATA=true` 使用模拟数据进行测试

3. **内存不足**
   - 如果处理大量HTML文件时遇到内存不足的问题，可以考虑分批处理
   - 增加Node.js的内存限制: `node --max-old-space-size=4096 index.js`

4. **HTML内容为空**
   - 当数据库中的html_content字段为空时，脚本会自动生成默认HTML结构
   - 生成的PDF将包含"此文档内容为空"的提示信息

5. **压缩包分组不生效**
   - 检查 `SCHOOLS_PER_ZIP` 环境变量设置是否正确
   - 确保该值为正整数，默认为10个学校一个压缩包

6. **水印功能无效**
   - 确认 `WATERMARK_ENABLED` 设置为 `true`
   - 检查水印文字 `WATERMARK_TEXT` 是否设置
   - 水印默认布局为3行3列，自动调整透明度

## 开发说明

- **核心依赖**：
  - `puppeteer`：HTML到PDF的转换
  - `mysql2/promise`：异步数据库操作
  - `archiver`：ZIP压缩包创建
  - `fs-extra`：增强的文件系统操作
  - `dotenv`：环境变量管理

- **新增功能特性**：
  - **智能压缩包分组**：支持按学校数量动态分组压缩
  - **水印系统**：可配置的水印功能，支持开关和自定义文字
  - **表格样式优化**：自动为HTML表格添加边框样式
  - **空内容处理**：智能处理数据库中的空HTML内容
  - **错误恢复机制**：完善的错误处理和日志记录

- **测试脚本**：
  - `test_zip.js`：压缩包功能测试
  - `test_real_zip.js`：实际PDF文件压缩测试

## 许可证

MIT