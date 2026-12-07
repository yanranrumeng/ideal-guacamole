from docx import Document
import os

out_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'samples')
os.makedirs(out_dir, exist_ok=True)

doc = Document()
lines = [
    '语文测验',
    '1. 下列加点字读音全部正确的一项是（  ）',
    'A. 甲组读音',
    'B. 乙组读音',
    'C. 丙组读音',
    'D. 丁组读音',
    '2. 判断题：比喻是一种常见的修辞手法。（  ）',
    '3. 填空题：鲁迅原名______，浙江绍兴人。',
    '参考答案',
    '1.A 2.正确 3.周树人',
]
for line in lines:
    doc.add_paragraph(line)

path = os.path.join(out_dir, 'sample-paper.docx')
doc.save(path)
print('saved', path, os.path.getsize(path), 'bytes')
