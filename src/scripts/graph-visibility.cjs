exports.setGraphVisible=async function setGraphVisible(root,visible){
 const control=root.getByRole('switch',{name:'显示图像',exact:true});
 if((await control.getAttribute('aria-checked'))!==String(visible))await control.click();
};
