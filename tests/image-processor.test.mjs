import {test} from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {processImage} from '../lib/image-processor.ts';
import {uploadFeedback} from '../lib/upload-feedback.ts';

const sample = (width=40,height=24) => sharp({create:{width,height,channels:4,background:'#33558880'}});
for (const format of ['jpeg','png','webp']) {
  test(format+' decodes, rotates, strips metadata and trailing bytes', async()=>{
    const raw=await sample().withMetadata({orientation:6}).toFormat(format).toBuffer();
    const data=Buffer.concat([raw,Buffer.from('private-trailer-unsafe')]);
    const out=await processImage(data,'image/'+format,1024*1024);
    assert.ok(out);
    const meta=await sharp(out).metadata();
    assert.equal(meta.format,format);
    assert.equal(meta.width,24);
    assert.equal(meta.height,40);
    assert.equal(meta.exif,undefined);
    assert.equal(meta.orientation,undefined);
    assert.ok(!Buffer.from(out).includes('private-trailer-unsafe'));
    if(format!=='jpeg') assert.ok(meta.hasAlpha);
  });
}
test('rejects signature-only, truncated and wrong-type files',async()=>{
  const png=await sample().png().toBuffer();
  for(const input of [png.subarray(0,8),png.subarray(0,45),Buffer.from('<svg/>')])
    assert.equal(await processImage(input,'image/png',5000),null);
  assert.equal(await processImage(png,'image/jpeg',5000),null);
});
test('rejects oversize bytes and very long edges',async()=>{
  const png=await sample(8193,1).png().toBuffer();
  assert.equal(await processImage(png,'image/png',50000),null);
  assert.equal(await processImage(png,'image/png',10),null);
});
test('returns localized messages without server internals',()=>{
  assert.match(uploadFeedback('inactive_session'),/đăng nhập/);
  assert.doesNotMatch(uploadFeedback('unexpected-provider-string'),/unexpected/);
});
