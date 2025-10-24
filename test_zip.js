const fs = require('fs');
const path = require('path');
const archiver = require('archiver');

async function createZipArchive(files, zipPath, description) {
  return new Promise((resolve, reject) => {
    const output = fs.createWriteStream(zipPath);
    const archive = archiver('zip', { zlib: { level: 9 } });
    
    output.on('close', () => {
      console.log(`${description} 创建完成: ${zipPath} (${archive.pointer()} bytes)`);
      resolve();
    });
    
    archive.on('error', reject);
    archive.pipe(output);
    
    // 添加文件到压缩包
    files.forEach(file => {
      if (file.category) {
        // 在ZIP中创建子目录结构
        const zipEntryPath = path.join(file.category, file.name);
        archive.file(file.path, { name: zipEntryPath });
      } else {
        archive.file(file.path, { name: file.name });
      }
    });
    
    archive.finalize();
  });
}

async function testZipCreation() {
  console.log('测试压缩包创建功能...');
  
  // 模拟两个学校的PDF文件数据
  const allSchoolPdfFiles = [
  ];
  
  const zipDir = 'output/zips';
  const schoolsPerZip = 1; // 每个压缩包包含1个学校
  
  console.log(`配置：每 ${schoolsPerZip} 个学校为一个压缩包`);
  console.log(`开始创建压缩包，共 ${allSchoolPdfFiles.length} 个有效学校`);
  
  let zipIndex = 1;
  let currentBatchFiles = [];
  let currentBatchSchools = [];
  
  for (let i = 0; i < allSchoolPdfFiles.length; i++) {
    const schoolData = allSchoolPdfFiles[i];
    currentBatchFiles = currentBatchFiles.concat(schoolData.pdfFiles);
    currentBatchSchools.push(schoolData.schoolName);
    
    // 如果达到配置的学校数量，创建压缩包
    if (currentBatchSchools.length >= schoolsPerZip) {
      const zipPath = path.join(zipDir, `batch_${zipIndex}.zip`);
      await createZipArchive(currentBatchFiles, zipPath, `批次${zipIndex}`);
      
      console.log(`压缩包 ${zipIndex} 创建完成，包含 ${currentBatchSchools.length} 个学校: ${currentBatchSchools.join(', ')}`);
      console.log(`压缩包 ${zipIndex} 包含 ${currentBatchFiles.length} 个PDF文件`);
      
      zipIndex++;
      currentBatchFiles = [];
      currentBatchSchools = [];
    }
  }
  
  // 处理剩余的学校（如果还有的话）
  if (currentBatchFiles.length > 0) {
    const zipPath = path.join(zipDir, `batch_${zipIndex}.zip`);
    await createZipArchive(currentBatchFiles, zipPath, `批次${zipIndex}`);
    
    console.log(`压缩包 ${zipIndex} 创建完成，包含 ${currentBatchSchools.length} 个学校: ${currentBatchSchools.join(', ')}`);
    console.log(`压缩包 ${zipIndex} 包含 ${currentBatchFiles.length} 个PDF文件`);
  }
  
  console.log(`共创建了 ${zipIndex - 1} 个压缩包`);
  console.log('压缩包创建功能测试完成！');
}

testZipCreation().catch(console.error);